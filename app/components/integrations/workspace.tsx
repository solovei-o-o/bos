'use client'

import { PrimaryTools } from './primary-tools'
import { TelegramSold } from './telegram-sold'
import { ZapApprovals } from './zap-approvals'
import { SalesRouting } from './sales-routing'
import { useInitialRead } from '../use-initial-read'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Clipboard, Eye, EyeOff, KeyRound, Link2, RefreshCw, ShieldCheck, Webhook, X } from 'lucide-react'
import { useI18n } from '../i18n'
import { jsonBody } from '../api'
import { adminBase } from '../leadgen/api'
import { Alert, Badge, Busy, date, Empty, Field } from '../leadgen/ui'
import type { Api, Session, Snapshot } from '../leadgen/types'
import { buildUtmLink, integrationError, queueLabel } from './model'
import type { EventDestination, EventsData, IntakeKeys, IntakeKey } from './model'
import './integrations.css'

type Secret = { id:string; kind: 'source' | 'event'; label: string; value: string; source?:string }
type Tab = 'intake' | 'webhooks' | 'utm' | 'zapier' | 'telegram'
export function IntegrationsWorkspace({ data, session, apiClient }: { data: Snapshot; session: Session; apiClient: Api }) {
  const { t } = useI18n(), [tab, setTab] = useState<Tab>('intake')
  const [keys, setKeys] = useState<IntakeKeys | null>(null), [events, setEvents] = useState<EventsData | null>(null)
  const [keyError, setKeyError] = useState(''), [eventError, setEventError] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [secret, setSecret] = useState<Secret | null>(null)
  const [chosenSource, setSourceId] = useState<string>(), [editing, setEditing] = useState<EventDestination | null>(null), [dirty, setDirty] = useState(false)
  const sourceId=chosenSource ?? data.sources[0]?.id ?? ''
  const [drain, setDrain] = useState<Record<string, unknown> | null>(null)
  const epoch = useRef(0), mutation = useRef(false)
  const permitted = session.appRole === 'owner' || session.appRole === 'admin' || session.appRole === 'buying_head'
  const clearSensitive = useCallback(() => {
    epoch.current++
    setKeys(null);setEvents(null);setSecret(null);setEditing(null);setDirty(false)
    setDrain(null);setNotice('');setLoading(false)
  }, [])
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!permitted || session.replica) return
    const current = ++epoch.current
    const results = await Promise.allSettled([
      apiClient<IntakeKeys>(adminBase + '/intake-keys', { signal }), apiClient<EventsData>(adminBase + '/events', { signal }),
    ])
    if (signal?.aborted || current !== epoch.current) return
    setKeyError(''); setEventError('')
    if (results.some(result => result.status === 'rejected' && result.reason && typeof result.reason === 'object' && [401,403].includes(Number(result.reason.status)))) {
      clearSensitive(); setError('Доступ изменился. Обновите страницу.'); setLoading(false); return
    }
    if (results[0].status === 'fulfilled') setKeys(results[0].value); else setKeyError(integrationError(results[0].reason))
    if (results[1].status === 'fulfilled') setEvents(results[1].value); else setEventError(integrationError(results[1].reason))
    setLoading(false)
  }, [apiClient, permitted, session.replica, clearSensitive])
  useInitialRead(load)
  function reload() { setLoading(true); return load() }
  useEffect(() => { if (!dirty) return; const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }; window.addEventListener('beforeunload', protect); return () => window.removeEventListener('beforeunload', protect) }, [dirty])
  const selectedSource = data.sources.find(source => source.id === sourceId), selectedKey = keys?.keys.find(key => key.sourceId === sourceId)
  const sourceReady = Boolean(selectedSource?.active && data.projects.find(project => project.id === selectedSource.projectId)?.active && data.teams.find(team => team.id === selectedSource.teamId)?.active)
  const intakeEndpoint = keys?.endpoint || ''
  async function perform<T,>(path: string, body: unknown): Promise<T | null> {
    if (mutation.current) return null
    mutation.current = true; setBusy(true); setError(''); setNotice('')
    try { return await apiClient<T>(adminBase + path, { method: 'POST', ...jsonBody(body) }) }
    catch (cause) {
      setError(cause && typeof cause === 'object' && 'status' in cause ? integrationError(cause) : 'Ответ сервера не получен. Обновите список и проверьте сохранённые изменения перед повтором.')
      if (cause && typeof cause === 'object' && 'status' in cause && [401,403].includes(Number(cause.status))) clearSensitive()
      return null
    } finally { mutation.current = false; setBusy(false) }
  }
  async function changeKey(action: 'rotate' | 'revoke') {
    if (!selectedSource || !window.confirm(t(action === 'rotate' ? 'Создать новый ключ? Предыдущий ключ этого источника перестанет работать.' : 'Отозвать ключ? Внешний приём заявок с этим ключом остановится.'))) return
    const result = await perform<{key: IntakeKey; token?: string}>('/intake-keys', { action, sourceId, ...(selectedKey ? { revision: selectedKey.revision } : {}) })
    if (!result) return
    if (result.token) setSecret({id:crypto.randomUUID(),source:sourceId,kind:'source',
      label:[selectedSource.name,data.projects.find(project=>project.id===selectedSource.projectId)?.name].filter(Boolean).join(' · '),value:result.token})
    else if (secret?.kind === 'source' && secret.source === sourceId) setSecret(null)
    setKeys(old => ({ endpoint:old?.endpoint || null, keys: [...(old?.keys || []).filter(key => key.sourceId !== sourceId), result.key] }))
    setNotice(action === 'rotate' ? 'Новый ключ создан. Он доступен только в этом окне.' : 'Ключ отозван.'); await reload()
  }
  async function saveDestination(body: Record<string, unknown>) {
    const result = await perform<{destination:EventDestination;secret?:string}>('/events',body)
    if (!result) return false
    setDirty(false); setEditing(null)
    if (result.secret) setSecret({id:crypto.randomUUID(),kind:'event',label:result.destination.name,value:result.secret})
    setNotice('Настройки вебхука сохранены.'); await reload(); return true
  }
  async function pause(destination: EventDestination) {
    await saveDestination({id:destination.id,revision:destination.revision,name:destination.name,scopeType:destination.scopeType,projectId:destination.projectId,...(destination.sourceId?{sourceId:destination.sourceId}:{}),...(destination.clientId?{clientId:destination.clientId}:{}),endpoint:destination.endpoint,events:destination.events,retrySafe:destination.retrySafe,active:!destination.active})
  }
  async function drainQueue() {
    const result = await perform<Record<string,unknown>>('/events/drain',{})
    if (!result) return
    setDrain(result); setNotice('Обработка очереди завершена. Результат показан ниже.'); await reload()
  }
  function chooseTab(next: Tab) { if (next === tab) return; if (dirty && !window.confirm(t('Есть несохранённые изменения. Перейти и удалить черновик?'))) return; setDirty(false); setEditing(null); setTab(next) }
  const reviewAllowed=session.appRole==='owner'||session.appRole==='admin'
  if (!permitted) return <Alert error>{t('Этот раздел недоступен для вашей роли.')}</Alert>

  if(session.replica)return <div className="ig-workspace">
    <PrimaryTools origin={session.primaryDesk} mode="admin"/>
    <UtmBuilder/>
  </div>

  return <div className="ig-workspace"><div className="ig-tabs" role="group" aria-label={t('Разделы интеграций')}>{([{id:'intake',label:'Приём лидов по API'},{id:'webhooks',label:'Вебхуки и события'},{id:'utm',label:'UTM-ссылка'},{id:'zapier',label:'Zapier'},{id:'telegram',label:'Telegram Sold'}] as const).filter(item=>!['zapier','telegram'].includes(item.id)||reviewAllowed).map(item => <button key={item.id} className={tab === item.id ? 'lr-primary' : 'lr-secondary'} aria-pressed={tab === item.id} onClick={() => chooseTab(item.id)}>{t(item.label)}</button>)}<button className="lr-secondary" disabled={loading || busy || dirty} onClick={() => void reload()}><RefreshCw size={16} aria-hidden="true"/>{t('Обновить данные')}</button></div>
    {error ? <Alert error>{t(error)}</Alert> : null}{notice ? <Alert>{t(notice)}</Alert> : null}
    {secret && (secret.kind==='source'?tab==='intake'&&sourceId===secret.source:tab==='webhooks') &&
      <OneTimeSecret key={secret.id} secret={secret} onClose={() => setSecret(null)}/>}
    {loading && !keys && !events ? <Busy/> : null}
    {tab === 'intake' ? <>{keyError ? <Alert error>{t(keyError)}</Alert> : null}<section className="ig-panel"><div className="lg-section-title"><h2><KeyRound size={21} aria-hidden="true"/>{t('API-ключ источника')}</h2><Badge value={selectedKey?.active && selectedSource?.active ? 'active' : 'pending'}>{t(selectedKey?.active ? 'Ключ активен' : 'Ключ не выпущен или отозван')}</Badge></div><p className="lg-help">{t('Ключ передаётся только с вашего сервера в заголовке Authorization. Не вставляйте его в лендинг, браузерный код или URL.')}</p><Field label={t('Источник')}><select value={sourceId} onChange={event => { setSourceId(event.target.value); setNotice('') }} disabled={busy}><option value="">{t('Выберите источник')}</option>{data.sources.map(source => <option value={source.id} key={source.id}>{source.name} · {data.projects.find(project => project.id === source.projectId)?.name}</option>)}</select></Field>{selectedSource ? <><dl className="ig-facts"><div><dt>{t('Проект')}</dt><dd>{data.projects.find(project => project.id === selectedSource.projectId)?.name || '—'}</dd></div><div><dt>{t('Источник')}</dt><dd>{t(selectedSource.active ? 'Активен' : 'На паузе')}</dd></div><div><dt>{t('Последние символы ключа')}</dt><dd><bdi>{selectedKey?.keySuffix ? '…' + selectedKey.keySuffix : '—'}</bdi></dd></div><div><dt>{t('Обновлён')}</dt><dd>{date(selectedKey?.updatedAt)}</dd></div></dl><div className="ig-actions"><button className="lr-primary" disabled={busy || loading || !keys || !sourceReady} onClick={() => void changeKey('rotate')}>{t(selectedKey?.active ? 'Заменить ключ' : 'Создать ключ')}</button><button className="lr-secondary" disabled={busy || !selectedKey?.active} onClick={() => void changeKey('revoke')}>{t('Отозвать ключ')}</button></div>{!sourceReady ? <p className="ig-warning">{t('Активируйте проект, команду и источник. Наличие ключа не включает приём заявок.')}</p> : null}</> : <Empty title={t('Сначала создайте источник')}>{t('Проект, команда и источник настраиваются в CRM.')}</Empty>}</section>
      <section className="ig-panel"><h2>{t('Подключение сервера отправителя')}</h2>{!intakeEndpoint ? <Alert>{t('Публичный адрес приёма ещё не настроен.')}</Alert> : null}<p className="lg-help">{t('Передавайте ID лида в externalId. Для отдельной отправки того же лида используйте новый submissionId. При сетевой ошибке повторите запрос с тем же submissionId. Повтор теста Zapier без submissionId появится в CRM один раз с меткой «Дубль».')}</p><Field label={t('Адрес приёма заявок')}><input readOnly value={intakeEndpoint || t('Публичный адрес приёма ещё не настроен.')} dir="ltr"/></Field><pre className="ig-code" dir="ltr">{'POST ' + (intakeEndpoint || '<PUBLIC_INTAKE_ENDPOINT>') + '\nAuthorization: Bearer <SOURCE_API_KEY>\nContent-Type: application/json'}</pre><pre className="ig-code" dir="ltr">{JSON.stringify({externalId:'YOUR_UNIQUE_LEAD_ID',firstName:'Example',phone:'+12025550162',zip:'90012',consent:{allowed:true,capturedAt:'ACTUAL_CONSENT_TIME_ISO_8601',textVersion:'YOUR_CONSENT_TEXT_VERSION'},campaign:'YOUR_CAMPAIGN',creative:'YOUR_CREATIVE',subid:'YOUR_SUBID'},null,2)}</pre><p className="lg-help">{t('Подставьте реальные данные и фактическое согласие человека. Статус сохранения заявки не подтверждает продажу или доставку клиенту.')}</p><p className="lg-help">{t('Ключ определяет источник и проект. Из браузера напрямую этот запрос не выполняется. Тестовые лиды помечаются полем test: true.')}</p></section></> : null}
    {tab === 'webhooks' ? <>{eventError ? <Alert error>{t(eventError)}</Alert> : null}{events ? <><section className="ig-panel"><div className="lg-section-title"><h2><Webhook size={21} aria-hidden="true"/>{t('HTTPS-вебхуки')}</h2><Badge value={events.webhookConfigured ? 'active' : 'blocked'}>{t(events.webhookConfigured ? 'Отправка настроена' : 'Отправка не настроена')}</Badge></div><p className="lg-help">{t('Включение назначения разрешает реальные HTTPS-отправки на одобренный сервер. Пауза назначения останавливает новые попытки для него.')}</p><p className="lg-help">{t('Разрешённые хосты')}: <bdi>{events.approvedHosts.join(', ') || t('Не заданы')}</bdi></p>{!events.webhookConfigured ? <Alert>{t('Для отправки администратор сервера должен настроить секрет шифрования и разрешённые хосты. Создание записи само по себе не подтверждает подключение.')}</Alert> : null}{events.destinations.length ? events.destinations.map(destination => <article className="ig-destination" key={destination.id}><div><h3>{destination.name}</h3><p><bdi>{destination.endpoint}</bdi></p><small>{data.projects.find(project => project.id === destination.projectId)?.name} · {destination.events.join(', ')}</small></div><Badge value={destination.active}>{t(destination.active ? 'Активен' : 'На паузе')}</Badge><div className="ig-actions"><button className="lr-secondary" disabled={busy} onClick={() => { if (dirty && !window.confirm(t('Есть несохранённые изменения. Перейти и удалить черновик?'))) return; setDirty(false); setEditing(destination) }}>{t('Редактировать')}</button><button className="lr-secondary" disabled={busy || dirty || !events.webhookConfigured && !destination.active} onClick={() => void pause(destination)}>{t(destination.active ? 'Приостановить' : 'Включить')}</button></div></article>) : <Empty title={t('Вебхуки ещё не добавлены')}>{t('Создайте назначение для проекта, источника или клиента.')}</Empty>}</section><WebhookForm key={editing ? editing.id + ':' + editing.revision : 'new'} data={data} events={events} destination={editing} busy={busy} onDirty={setDirty} onSave={saveDestination} onCancel={() => { setDirty(false); setEditing(null) }}/>
      <section className="ig-panel"><h2>{t('Проверка подписи на сервере получателя')}</h2><p className="lg-help">{t('Используйте весь секрет lgwh_… как UTF-8 ключ HMAC-SHA256. Проверяйте подпись по исходным байтам тела, до разбора JSON.')}</p><pre className="ig-code" dir="ltr">{'X-Leadgen-Event-Id: <stable event ID>\nIdempotency-Key: <stable delivery ID>\nX-Leadgen-Timestamp: <Unix seconds>\nX-Leadgen-Signature: sha256=<lowercase hex HMAC>\n\nHMAC-SHA256(secret, timestamp + \".\" + rawBody)'}</pre><p className="lg-help">{t('Сверяйте допустимый возраст timestamp и сохраняйте Idempotency-Key у получателя. Доставка одного события может повториться только при разрешённой безопасной повторной попытке.')}</p></section><section className="ig-panel"><div className="lg-section-title"><h2>{t('Журнал доставки событий')}</h2><button className="lr-secondary" disabled={busy || dirty || !events.webhookConfigured} onClick={() => void drainQueue()}>{t('Обработать очередь')}</button></div><p className="lg-help">{t('Обрабатываются только разрешённые сервером ожидающие попытки. Неопределённые результаты требуют ручной сверки и не отправляются повторно этой кнопкой.')}</p>{drain ? <div className="ig-drain" role="status">{Object.entries(drain).filter(([,value]) => typeof value === 'number' || typeof value === 'boolean').map(([key,value]) => <span key={key}><strong>{t(({claimed:'Взято в обработку',delivered:'Доставлено',retry:'Ожидает повторной попытки',failed:'Ошибка доставки',unknown:'Требует ручной сверки',cancelled:'Отменено',recovered:'Восстановлено'} as Record<string,string>)[key] || key)}</strong><b>{String(value)}</b></span>)}</div> : null}{events.queue.length ? <div className="lg-table-wrap"><table className="lg-table"><thead><tr>{['Событие','Назначение','Статус','Попытки','Ответ','Следующая попытка'].map(label => <th key={label}>{t(label)}</th>)}</tr></thead><tbody>{events.queue.map(job => <tr key={job.id}><td data-label={t('Событие')}><bdi>{job.type}</bdi><small>{date(job.createdAt)}</small></td><td data-label={t('Назначение')}>{events.destinations.find(destination => destination.id === job.destinationId)?.name || job.destinationId}</td><td data-label={t('Статус')}><Badge value={job.state}>{t(queueLabel(job.state))}</Badge></td><td data-label={t('Попытки')}>{job.attempts}</td><td data-label={t('Ответ')}>{job.httpStatus || '—'}<small>{job.errorCode || ''}</small></td><td data-label={t('Следующая попытка')}>{['queued','retry','retrying'].includes(job.state) ? date(job.nextAttemptAt) : '—'}</td></tr>)}</tbody></table></div> : <Empty title={t('Журнал доставки пуст')}>{t('События появятся после изменений лидов и настройки получателя.')}</Empty>}</section></> : null}</> : null}
    {tab==='intake'&&(session.appRole==='owner'||session.appRole==='admin')&&<SalesRouting apiClient={apiClient}/>}
    {tab==='telegram'&&reviewAllowed&&<TelegramSold apiClient={apiClient}/>}
    {tab==='zapier'&&reviewAllowed&&<ZapApprovals apiClient={apiClient}/>}
    {tab === 'utm' ? <UtmBuilder/> : null}
    <section className="ig-panel"><h2>{t('Другие подключения')}</h2><p className="lg-help">{t('Телефон проекта доступен во вкладке «Звонки» в карточке назначенного лида. Для рекламных сетей и мессенджеров настройте отдельные подключения.')}</p></section>
  </div>
}

function OneTimeSecret({ secret, onClose }: { secret: Secret; onClose: () => void }) {
  const { t } = useI18n(), [revealed, setRevealed] = useState(false), [copied, setCopied] = useState(false), [error, setError] = useState('')
  async function copy() { try { await navigator.clipboard.writeText(secret.value); setCopied(true) } catch { setError('Не удалось скопировать. Откройте ключ и сохраните его вручную.') } }
  return <section className="ig-secret" aria-label={t('Новый секрет')}><div className="lg-section-title"><h2><ShieldCheck size={22} aria-hidden="true"/>{t(secret.kind === 'source' ? 'Новый ключ источника' : 'Секрет подписи вебхука')}: {secret.label}</h2><button className="lr-icon" onClick={onClose} aria-label={t('Скрыть и закрыть секрет')}><X size={20} aria-hidden="true"/></button></div><p>{t('Секрет показан один раз. Сохраните его в защищённом хранилище. После закрытия восстановить это значение нельзя.')}</p><input type={revealed ? 'text' : 'password'} readOnly value={revealed?secret.value:'••••••••••••'} dir="ltr" autoComplete="off" aria-label={t('Значение секрета')}/><div className="ig-actions"><button className="lr-secondary" onClick={() => setRevealed(value => !value)}>{revealed ? <EyeOff size={17} aria-hidden="true"/> : <Eye size={17} aria-hidden="true"/>}{t(revealed ? 'Скрыть' : 'Показать')}</button><button className="lr-secondary" onClick={() => void copy()}><Clipboard size={17} aria-hidden="true"/>{t(copied ? 'Скопировано' : 'Скопировать секрет')}</button><button className="lr-secondary" onClick={onClose}>{t('Закрыть и удалить из окна')}</button></div>{error ? <p className="ig-warning" role="alert">{t(error)}</p> : null}</section>
}

function WebhookForm({ data, events, destination, busy, onDirty, onSave, onCancel }: { data: Snapshot; events: EventsData; destination: EventDestination | null; busy: boolean; onDirty: (value:boolean) => void; onSave: (body:Record<string,unknown>) => Promise<boolean>; onCancel: () => void }) {
  const { t } = useI18n(), [projectId, setProjectId] = useState(destination?.projectId || data.projects[0]?.id || ''), [scope, setScope] = useState(destination?.scopeType || 'project'), [error, setError] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const sources = data.sources.filter(source => source.projectId === projectId), clients = data.clients.filter(client => client.projectId === projectId)
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); const form = event.currentTarget, f = new FormData(form), endpoint = String(f.get('endpoint') || '')
    let url: URL
    try { url = new URL(endpoint); if (url.protocol !== 'https:' || url.username || url.password) throw new Error() } catch { setError('Укажите публичный HTTPS-адрес без логина и пароля.'); return }
    if (f.getAll('events').length === 0) { setError('Выберите хотя бы одно событие.'); return }
    const body = { ...(destination ? {id:destination.id,revision:destination.revision}:{}),name:String(f.get('name')),scopeType:scope,projectId,...(scope === 'source' ? {sourceId:String(f.get('sourceId'))}:{}),...(scope === 'client' ? {clientId:String(f.get('clientId'))}:{}),endpoint:url.href,events:f.getAll('events').map(String),retrySafe:f.get('retrySafe') === 'on',active:f.get('active') === 'on' }
    if (await onSave(body)) { onDirty(false); if (!destination) form.reset() }
  }
  return <form ref={formRef} className="ig-panel ig-form" onSubmit={submit} onChangeCapture={() => onDirty(true)}><fieldset disabled={busy}><div className="lg-section-title"><h2>{t(destination ? 'Изменить вебхук' : 'Добавить HTTPS-вебхук')}</h2><button type="button" className="lr-secondary" onClick={() => { if (!window.confirm(t('Очистить текущий черновик вебхука?'))) return; formRef.current?.reset(); setProjectId(destination?.projectId || data.projects[0]?.id || ''); setScope(destination?.scopeType || 'project'); onDirty(false); onCancel() }}>{t(destination ? 'Отмена' : 'Очистить черновик')}</button></div>{error ? <Alert error>{t(error)}</Alert> : null}<Field label={t('Название')}><input name="name" required maxLength={120} defaultValue={destination?.name || ''}/></Field><div className="lg-form-grid"><Field label={t('Проект')}><select required value={projectId} onChange={event => setProjectId(event.target.value)}><option value="">{t('Выберите проект')}</option>{data.projects.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}</select></Field><Field label={t('Область событий')}><select value={scope} onChange={event => setScope(event.target.value as EventDestination['scopeType'])}><option value="project">{t('Проект')}</option><option value="source">{t('Источник')}</option><option value="client">{t('Клиент')}</option></select></Field></div>{scope === 'source' ? <Field label={t('Источник')}><select key={'source-' + projectId} name="sourceId" defaultValue={destination?.sourceId || ''} required><option value="">{t('Выберите источник')}</option>{sources.map(source => <option value={source.id} key={source.id}>{source.name}</option>)}</select></Field> : null}{scope === 'client' ? <Field label={t('Клиент')}><select key={'client-' + projectId} name="clientId" defaultValue={destination?.clientId || ''} required><option value="">{t('Выберите клиента')}</option>{clients.map(client => <option value={client.id} key={client.id}>{client.name}</option>)}</select></Field> : null}<Field label={t('HTTPS-адрес получателя')}><input name="endpoint" type="url" dir="ltr" required maxLength={2000} defaultValue={destination?.endpoint || ''} placeholder="https://your-server.example/webhook"/></Field><fieldset className="ig-event-options"><legend>{t('События')}</legend>{events.availableEvents.map(event => <label key={event}><input type="checkbox" name="events" value={event} defaultChecked={destination?.events.includes(event)}/><bdi>{event}</bdi></label>)}</fieldset><label className="ig-check"><input type="checkbox" name="retrySafe" defaultChecked={destination?.retrySafe || false}/>{t('Получатель удаляет дубли по Idempotency-Key; повторная доставка безопасна.')}</label><label className="ig-check"><input type="checkbox" name="active" defaultChecked={destination?.active || false} disabled={!events.webhookConfigured}/>{t('Включить реальные отправки')}</label>{!events.webhookConfigured ? <p className="lg-help">{t('Включение отправки требует серверной конфигурации.')}</p> : null}<button className="lr-primary" disabled={busy || !projectId}>{t('Сохранить вебхук')}</button></fieldset></form>
}

function UtmBuilder() {
  const { t } = useI18n(), [result, setResult] = useState(''), [error, setError] = useState(''), [copied, setCopied] = useState(false)
  const generation=useRef(0)
  function invalidate(){
    generation.current++
    setCopied(false)
    setError('')
    setResult('')
  }
  function build(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const f = new FormData(event.currentTarget); invalidate(); try { setResult(buildUtmLink(String(f.get('destination') || ''),Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content','utm_term','subid'].map(key => [key,String(f.get(key) || '')])))) } catch (cause) { setResult(''); setError(cause instanceof Error ? cause.message : 'Укажите существующий HTTPS-адрес страницы.') } }
  async function copy() {
    const active=++generation.current
    try {
      await navigator.clipboard.writeText(result)
      if(active===generation.current){setError('');setCopied(true)}
    }catch{
      if(active===generation.current)setError('Не удалось скопировать. Выделите ссылку и сохраните её вручную.')
    }
  }
  return <form className="ig-panel ig-form" onSubmit={build} onInput={invalidate}><h2><Link2 size={20} aria-hidden="true"/>{t('UTM-ссылка на существующую страницу')}</h2><p className="lg-help">{t('Конструктор добавляет метки к вашему HTTPS-адресу. Он не создаёт лендинг и не подключает форму к CRM.')}</p>{error ? <Alert error>{t(error)}</Alert> : null}<Field label={t('Существующий HTTPS-адрес')}><input type="url" name="destination" dir="ltr" required placeholder="https://your-existing-site.example/offer"/></Field><div className="lg-form-grid">{['utm_source','utm_medium','utm_campaign','utm_content','utm_term','subid'].map(key => <Field key={key} label={key}><input name={key} dir="auto" maxLength={250}/></Field>)}</div><button className="lr-primary" type="submit">{t('Собрать ссылку')}</button>{result ? <div className="ig-utm-result"><Field label={t('Готовая ссылка')}><textarea readOnly rows={4} value={result} dir="ltr"/></Field><button type="button" className="lr-secondary" onClick={() => void copy()}><Clipboard size={17} aria-hidden="true"/>{t(copied ? 'Скопировано' : 'Скопировать ссылку')}</button></div> : null}</form>
}
