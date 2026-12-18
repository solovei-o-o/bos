'use client'
import {useState} from 'react'
import {words} from '../../lib/journey'
import {assistantPath} from '../../lib/assistant'
import {currentLocale} from '../i18n/core'
import type {listProgress} from '../../server/clickup-sync'
import {Modal,send,State,useAction,useLoad} from './tools'

type Cursor=Awaited<ReturnType<typeof listProgress>>
const api=assistantPath+'?operation=owner'
export function SyncPage({listId,nodes,refresh}:{listId:string;nodes:Map<string,string>;refresh:()=>void}){
  const q=useLoad<Cursor>(api+'&list='+encodeURIComponent(listId))
  const a=useAction(),t=words(currentLocale())
  const [pending,select]=useState<Cursor>()
  const [result,set]=useState<'busy'|'complete'|'progress'>()
  const go=async()=>{
    if(!pending)return
    const {nodeId,page}=pending
    if(await a.run(async()=>{
      const response=await send<{status:'busy'|'complete'|'progress'}>(api,{action:'sync',confirm:true,listId,page,nodeId})
      set(response.status);q.retry();refresh()
    })){select(undefined)}
  }
  return <div className="ym-stack">
    <State query={q}/>
    {q.data&&<div className="ym-row ym-wrap">
      <button type="button" data-page-sync className="ym-btn" disabled={a.busy} onClick={()=>{set(undefined);select(q.data)}}>
        {t('Синхронізувати сторінку','Синхронизировать страницу','Sync page','סנכרון עמוד')} {q.data.page+1}
      </button>
      {result&&<small role="status">{result==='busy'?t('Уже виконується','Уже выполняется','Already running','כבר פועל'):
        result==='complete'?t('Список синхронізовано','Список синхронизирован','List synced','הרשימה סונכרנה'):
        t('Сторінку оброблено. Синхронізація триває частинами.','Страница обработана. Синхронизация выполняется по частям.',
          'Page processed. More pages remain.','העמוד עובד. נותרו עמודים נוספים.')}</small>}
    </div>}
    {pending&&<Modal title="ClickUp" onClose={()=>select(undefined)} busy={a.busy}>
      <div className="ym-stack">
        <p><bdi>{pending.name||listId}</bdi> → <bdi>{nodes.get(pending.nodeId)||pending.nodeId}</bdi></p>
        <p>{t('Додати й оновити задачі з однієї сторінки цього списку? Статуси й дати в плані можуть змінитися. ClickUp залишиться без змін.',
          'Добавить и обновить задачи с одной страницы этого списка? Статусы и даты в плане могут измениться. ClickUp останется без изменений.',
          'Import and update one page of tasks from this list? Plan dates and status may change. ClickUp will stay unchanged.',
          'לייבא ולעדכן עמוד אחד מהרשימה? תאריכים ומצבים בתוכנית עשויים להשתנות. אין שינוי ב־ClickUp.')}</p>
        {a.feedback}
        <button type="button" data-confirm-sync className="ym-btn ym-primary" disabled={a.busy} onClick={()=>void go()}>
          {t('Імпортувати сторінку','Импортировать страницу','Import page','ייבוא עמוד')} {pending.page+1}
        </button>
      </div>
    </Modal>}
  </div>
}
