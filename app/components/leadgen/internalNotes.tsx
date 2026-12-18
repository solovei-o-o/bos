import {commentAudiences,type CommentAudience} from '../../lib/lead-comments'
import { tr } from '../i18n/core'
import { useI18n } from '../i18n'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { MessageSquare, Plus, Tag, X } from 'lucide-react'
import { jsonBody } from '../api'
import { errorText } from './api'
import type { Api, LeadComment } from './types'
import { Alert, date, Field } from './ui'

type Props = { compactHistory?:ReactNode; onBusyChange?:(busy:boolean)=>void; readOnlyTags?:boolean; commentsFirst?:boolean; fixedAudience?:boolean; commentsOnly?:boolean; leadId: string; base: string; apiClient: Api; tags: string[]; comments: LeadComment[]; onChanged: () => Promise<void>; onDirtyChange?:(dirty:boolean)=>void }
const audienceLabel:Record<CommentAudience,string> = {internal:'Внутренняя заметка',worker:'Заметка для исполнителя',buyer:'Офис и баинг источника',shared:'Офис, исполнитель и баинг источника'}
export function InternalNotes({ leadId, base, apiClient, tags, comments, onChanged,onDirtyChange,onBusyChange,compactHistory,fixedAudience=false,commentsOnly=false,commentsFirst=false,readOnlyTags=false }: Props) {
 useI18n()

 const heading=useId()
 const [tag, setTag] = useState(''), [comment, setComment] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
 useEffect(()=>{onDirtyChange?.(Boolean(tag || comment))},[tag,comment,onDirtyChange])
 const [selectedAudience,setAudience]=useState<CommentAudience>('shared')
 const audience=fixedAudience?'shared':selectedAudience
 const requests = useRef(new Map<string, string>()), inFlight = useRef(false)
 async function mutate(kind: 'tags' | 'comments', payload: Record<string, unknown>, fingerprint: string) {
  if (inFlight.current) return false
  inFlight.current = true; onBusyChange?.(true)
  setBusy(true); setError(''); setNotice('')
  const requestId = requests.current.get(fingerprint) || crypto.randomUUID(); requests.current.set(fingerprint, requestId)
  try { await apiClient(`${base}/leads/${encodeURIComponent(leadId)}/${kind}`, { method: 'POST', ...jsonBody({ requestId, ...payload }), ...(compactHistory ? {headers:{Prefer:'return=minimal'}} : {}) }); await onChanged(); requests.current.delete(fingerprint); return true }
  catch (e) { setError(errorText(e)); return false }
  finally { inFlight.current = false; onBusyChange?.(false); setBusy(false) }
 }
 async function addTag(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const value = tag.trim(); if (!value) return; if (await mutate('tags', { tag: value, action: 'add' }, `tag:add:${value}`)) { setTag(''); setNotice("Тег добавлен") } }
 async function removeTag(value: string) { if (await mutate('tags', { tag: value, action: 'remove' }, `tag:remove:${value}`)) setNotice("Тег удалён") }
 async function addComment(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); const value = comment.trim(); if (!value) return; if (await mutate('comments', { body: value, audience }, `comment:${audience}:${value}`)) { setComment(''); setNotice("Комментарий добавлен") } }
 const tagsSection=!commentsOnly&&<section aria-labelledby={heading+'-tags'}><div className="lg-section-title"><h3 id={heading+'-tags'}><Tag size={17} aria-hidden="true" />{tr("Внутренние теги")}</h3></div><div className="lg-tag-list">{tags.length ? tags.map(value => <span className="lg-tag" key={value}><span>{value}</span>{!readOnlyTags&&<button type="button" aria-label={tr("Удалить тег {0}", value)} disabled={busy} onClick={() => void removeTag(value)}><X size={14} aria-hidden="true" /></button>}</span>) : <p className="lg-help">{tr("Тегов пока нет.")}</p>}</div>{!readOnlyTags&&<form className="lg-tag-form" onSubmit={addTag}><Field label={tr("Новый тег")}><input name="tag" value={tag} onChange={event => setTag(event.target.value)} maxLength={40} placeholder={tr("Например, нужен повторный звонок")} disabled={busy || tags.length >= 20} /></Field><button className="lr-secondary" type="submit" disabled={busy || tags.length >= 20 || !tag.trim()}><Plus size={16} aria-hidden="true" />{tr("Добавить тег")}</button></form>}{!readOnlyTags&&tags.length >= 20 ? <p className="lg-help" role="status">{tr("У лида может быть до 20 тегов. Удалите ненужный тег, чтобы добавить новый.")}</p> : null}</section>
 const commentsSection=<section aria-label={tr("Комментарии по заявке")}>{!compactHistory&&<div className="lg-section-title"><h3 id={heading+'-comments'}><MessageSquare size={17} aria-hidden="true" />{tr("Комментарии по заявке")}</h3><span className="lg-help">{comments.length}</span></div>}<form className="lg-comment-form" onSubmit={addComment}>{fixedAudience?<p className="lg-help ma-comment-audience">{tr(audienceLabel.shared)}</p>:<Field label={tr("Тип комментария")}><select value={audience} disabled={busy} onChange={event=>setAudience(event.target.value as CommentAudience)}>{commentAudiences.map(key=><option key={key} value={key}>{tr(audienceLabel[key])}</option>)}</select></Field>}<Field label={tr("Комментарий сотрудника")} hint={tr("Баер видит комментарии к своим лидам. Контакты клиента в его кабинете скрыты.")}><textarea name="comment" value={comment} onChange={event => setComment(event.target.value)} rows={compactHistory?2:3} maxLength={4000} disabled={busy} placeholder={tr("Договорённости, контекст и следующие шаги")} /></Field><button className="lr-primary" type="submit" disabled={busy || !comment.trim()}>{busy ? tr("Сохраняется…") : tr("Добавить комментарий")}</button></form>{compactHistory ?? <CommentList comments={comments}/>}</section>
 return <div className="lg-internal-notes">
  {error ? <Alert error>{tr(error)}</Alert> : null}{notice ? <Alert>{tr(notice)}</Alert> : null}
  {commentsFirst?<>{commentsSection}{tagsSection}</>:<>{tagsSection}{commentsSection}</>}
 </div>
}

export function CommentList({comments}:{comments:LeadComment[]}) {
 return <div className="lg-comment-list">{comments.length ? comments.map(item => <article className="lg-comment" key={item.id}><header><strong>{item.authorName || tr("Сотрудник")}</strong><time dateTime={item.createdAt}>{date(item.createdAt)}</time></header><small>{tr(audienceLabel[item.audience??'internal'])}</small><p dir="auto">{item.body}</p></article>) : <p className="lg-help">{tr("Комментарии появятся здесь после сохранения.")}</p>}</div>
}
