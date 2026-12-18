'use client'

import {SyncPage} from '../team/clickup-page'
import {ui} from '../i18n/interface'
import type {readCorePlanning} from '../../server/core-planning'
import {registerLanguages} from '../i18n/uk.ts'
import { useEffect, useRef, useState } from 'react'
import type { readClickUpTasks, readClickUpDetails } from '../../server/clickup'
import { api, jsonBody } from '../api'
import { localeMetadata, useI18n } from '../i18n'
import { planningLabels } from './planning-labels'

const endpoint = '/api/core/planning/clickup'
type TaskPage = Awaited<ReturnType<typeof readClickUpTasks>>
type Receipt = { id: string; replayed: boolean; day: string }
type Source = Awaited<ReturnType<typeof readCorePlanning>>['clickUpLists'][number]
type Props = { paths: Map<string, string>; initialNode: string; onImported: () => void }

const words = registerLanguages({
  en: {
    title: 'ClickUp tasks', lastSync: 'Last full sync', pending: 'Waiting for the first full sync.', explanation: 'Choose a plan node. Imported tasks keep their ClickUp name and due date and are assigned to you. Tasks without a due date are scheduled for today in Kyiv.',
    loading: 'Loading ClickUp tasks…', empty: 'No open tasks on this page.', noDate: 'No due date',
    add: 'Import task', adding: 'Importing…', added: 'Task imported.', existing: 'Already in the plan.', open: 'Open in plan',
    loadError: 'Could not load the ClickUp list.', importError: 'Could not import the task.', denied: 'Access to this integration is unavailable.',
    limit: 'ClickUp has reached its request limit. Try again later.',
  },
  ru: {
    title: 'Задачи ClickUp', lastSync: 'Последняя полная синхронизация', pending: 'Ожидание первой полной синхронизации.', explanation: 'Выберите узел плана. Вы станете ответственным за задачу с названием и сроком из ClickUp. Задачи без срока попадают в план на сегодня по Киеву.',
    loading: 'Загрузка задач ClickUp…', empty: 'На этой странице нет открытых задач.', noDate: 'Без срока',
    add: 'Импортировать задачу', adding: 'Импортируем…', added: 'Задача импортирована.', existing: 'Задача уже в плане.', open: 'Открыть в плане',
    loadError: 'Не удалось загрузить список ClickUp.', importError: 'Не удалось импортировать задачу.', denied: 'Нет доступа к интеграции.',
    limit: 'Достигнут лимит запросов ClickUp. Повторите позже.',
  },
  he: {
    title: 'משימות ClickUp', lastSync: 'סנכרון מלא אחרון', pending: 'ממתינים לסנכרון המלא הראשון.', explanation: 'יש לבחור יחידה בתוכנית. משימות מיובאות משויכות אליכם ושומרות על השם ומועד היעד שלהן ב־ClickUp. משימות ללא מועד יעד ייקבעו להיום לפי שעון קייב.',
    loading: 'טוען משימות מ־ClickUp…', empty: 'אין משימות פתוחות בעמוד זה.', noDate: 'ללא מועד יעד',
    add: 'ייבוא משימה', adding: 'מייבא…', added: 'המשימה יובאה.', existing: 'המשימה כבר בתוכנית.', open: 'פתיחה בתוכנית',
    loadError: 'לא ניתן לטעון את הרשימה מ־ClickUp.', importError: 'לא ניתן לייבא את המשימה.', denied: 'אין גישה לחיבור הזה.',
    limit: 'מכסת הבקשות ל־ClickUp נוצלה. אפשר לנסות שוב מאוחר יותר.',
  },
})

function errorLabel(error: unknown, fallback: 'loadError' | 'importError') {
  const status = (error as { status?: number } | null)?.status
  if (status === 429) return 'limit'
  if (status === 401 || status === 403) return 'denied'
  return fallback
}

function ClickUpDetail({id,source}:{id:string;source?:string}){
  const {locale}=useI18n()
  const [data,show]=useState<Awaited<ReturnType<typeof readClickUpDetails>>|null>(null)
  const [error,fail]=useState(false),[revision,retry]=useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    api<Awaited<ReturnType<typeof readClickUpDetails>>>(endpoint+'?detail='+encodeURIComponent(id)+(source?'&source='+source:''),{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)show(result)})
      .catch(()=>{if(!controller.signal.aborted)fail(true)})
    return ()=>controller.abort()
  },[id,source,revision])
  if(error)return <p role="alert">{ui('Опис недоступний. Перевірте доступ і стан завдання.')} <button type="button"
    onClick={()=>{fail(false);retry(n=>n+1)}}>{planningLabels[locale].retry}</button></p>
  if(!data)return <p role="status">{ui('Завантажую опис завдання…')}</p>
  return <div className="ya-source-note">
    {data.priority&&<strong>{ui('Пріоритет · {0}',data.priority)}</strong>}
    {data.description&&<p dir="auto">{data.description}</p>}
    {data.checklists.map((group,index)=><div key={index}>
      <b dir="auto">{group.name}</b>
      <ul>{group.items.map((item,n)=><li dir="auto" key={n}>{item.done?<s>✓ {item.name}</s>:item.name}</li>)}</ul>
    </div>)}
    {!data.priority&&!data.description&&!data.checklists.length&&<p>{ui('Додаткових відомостей немає.')}</p>}
    <small>{data.truncated?ui('Показано частину завдання. Повний текст є в ClickUp.'):ui('Дані з ClickUp доступні тут лише для читання.')}</small>
  </div>
}

function ClickUpList({ paths, initialNode, onImported, source, details }: Props & {source?:string;details?:boolean}) {
  const { locale } = useI18n(), text = words[locale], labels = planningLabels[locale]
  const [selectedNode, setSelectedNode] = useState(initialNode)
  const [query, setQuery] = useState({ page: 0 })
  const { page } = query
  const [list, setList] = useState<TaskPage | null>(null)
  const [filter,setFilter]=useState(''),[selected,setSelected]=useState('')
  const matches=list?.tasks.filter(task=>[task.id,task.name,task.status].some(value=>value.toLowerCase().includes(filter.trim().toLowerCase())))??[]
  const [loadError, setLoadError] = useState<ReturnType<typeof errorLabel> | null>(null)
  const [saving, setSaving] = useState('')
  const [failure, setFailure] = useState<{ taskId: string; label: ReturnType<typeof errorLabel> } | null>(null)
  const [receipts, setReceipts] = useState(new Map<string, Receipt>())
  const pending = useRef<AbortController | null>(null)
  const nodeId = paths.has(selectedNode) ? selectedNode : ''
  const date = new Intl.DateTimeFormat(localeMetadata[locale].format, { dateStyle: 'medium', timeZone: 'UTC' })

  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    api<TaskPage>(endpoint + '?page=' + query.page + (source ? '&source='+source : ''), { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setList(result) })
      .catch(error => { if (!controller.signal.aborted) setLoadError(errorLabel(error, 'loadError')) })
    return () => controller.abort()
  }, [query,source])

  function loadPage(next: number) {
    setList(null)
    setSelected('')
    setFilter('')
    setLoadError(null)
    setFailure(null)
    setQuery({ page: next })
  }

  async function importTask(taskId: string) {
    if (!nodeId || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setSaving(taskId)
    setFailure(null)
    try {
      const result = await api<Receipt>(endpoint + '/import', {
        method: 'POST', signal: controller.signal, ...jsonBody({ taskId, nodeId, source }),
      })
      if (controller.signal.aborted) return
      setReceipts(previous => new Map(previous).set(taskId, result))
      if (!result.replayed) onImported()
    } catch (error) {
      if (controller.signal.aborted) return
      const label = errorLabel(error, 'importError')
      if (label === 'denied') { setList(null); setLoadError(label) }
      else setFailure({ taskId, label })
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setSaving('')
    }
  }

  return <>
    {loadError ? <p role="alert">{text[loadError]} <button type="button" onClick={() => loadPage(page)}>{labels.retry}</button></p>
      : !list && <p role="status">{text.loading}</p>}
    {list && <>
      <h3 dir="auto">{list.list.name}</h3>
      {list.tasks.length > 0 ? <>
        <p>{text.explanation}</p>
        <label className="plan-field"><span>{labels.node}</span>
          <select value={nodeId} disabled={!!saving} onChange={event => setSelectedNode(event.target.value)}>
            <option value="">{labels.chooseNode}</option>
            {Array.from(paths, ([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="plan-field"><span>{ui('Пошук на цій сторінці ClickUp')}</span>
          <input type="search" dir="auto" value={filter} onChange={event=>setFilter(event.target.value)}/>
        </label>
        {!matches.length&&<p role="status">{ui('За цим запитом немає завдань на сторінці.')}</p>}
        {matches.map(task => {
          const receipt = receipts.get(task.id)
          const link = /^https:\/\/app\.clickup\.com\/t\/[\w-]+$/.test(task.url) && task.url
          return <article className="plan-entry" key={task.id}>
            <div className="plan-entry-date">{task.dueDate ? <time dateTime={task.dueDate}>{date.format(new Date(task.dueDate + 'T00:00:00Z'))}</time> : text.noDate}</div>
            <div><h4 dir="auto">{details?<button type="button" aria-expanded={selected===task.id}
                onClick={()=>setSelected(selected===task.id?'':task.id)}>{task.name}</button>:task.name}</h4>
              <small><bdi>{task.status}</bdi>{link&&<> · <a href={link} target="_blank" rel="noopener noreferrer">{ui('Відкрити в ClickUp')} ↗</a></>}</small>
              {details&&selected===task.id&&<ClickUpDetail id={task.id} source={source}/>}
              {receipt ? <p role="status">{receipt.replayed ? text.existing : text.added}{' '}
                <a href={'/crm?' + new URLSearchParams({ view: 'plan', entry: receipt.id, day: receipt.day })}>{text.open}</a></p>
                : <div><button type="button" disabled={!nodeId || !!saving} onClick={() => void importTask(task.id)}>
                  {saving === task.id ? text.adding : text.add}</button></div>}
              {failure?.taskId === task.id && <p role="alert">{text[failure.label]}</p>}
            </div>
          </article>
        })}
      </> : <p>{text.empty}</p>}
    </>}
    {(page > 0 || list?.hasMore) && <nav className="plan-month-nav" aria-label={text.title}>
      <button type="button" disabled={page === 0 || !!saving} onClick={() => loadPage(page - 1)}>{labels.prevPage}</button>
      <span>{page + 1}</span>
      <button type="button" disabled={!list?.hasMore || !!saving} onClick={() => loadPage(page + 1)}>{labels.more}</button>
    </nav>}
  </>
}

export function ClickUpPanel({lastSync:previous,previewEnabled,lists,initialSource,manualPage,...props}: Props & {
  lastSync:string|null; previewEnabled:boolean; lists:Source[]; initialSource?:string; manualPage?:boolean
}) {
  const { locale } = useI18n()
  const [open, setOpen] = useState(!!initialSource)
  const [selected,setSelected] = useState(initialSource??'')
  const current=lists.find(l=>l.listId===selected)??lists[0]
  const lastSync=current?current.lastSync:previous
  const initialNode=current&&props.paths.has(current.nodeId)?current.nodeId:props.initialNode
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{words[locale].title}</summary>
    {open && <>
      {previewEnabled&&lists.length>1&&<label className="plan-field"><span>{ui('Список ClickUp')}</span>
        <select value={current.listId} onChange={event=>setSelected(event.target.value)}>
          {lists.map(source=><option dir="auto" key={source.listId} value={source.listId}>{source.name||ui('Основний список')}</option>)}
        </select></label>}
      <p>{current&&!current.sync?ui('Ручний імпорт'):lastSync ? <>{words[locale].lastSync} · <time dateTime={lastSync}>{new Intl.DateTimeFormat(
        localeMetadata[locale].format,{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Kyiv'},
      ).format(new Date(lastSync))}</time></> : words[locale].pending}</p>
      {manualPage&&current&&<SyncPage key={current.listId} listId={current.listId} nodes={props.paths} refresh={props.onImported}/>}
      {previewEnabled && <ClickUpList {...props} key={current?.listId} initialNode={initialNode} source={current?.listId} details={current?.details}/>}
    </>}
  </details>
}
