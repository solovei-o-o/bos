import type {SharedComment} from '../../lib/lead-comments'
import {useI18n} from '../i18n'
import {date} from './ui'

export function SharedComments({items,initiallyOpen=false}:{items?:SharedComment[];initiallyOpen?:boolean}) {
  const {t}=useI18n()
  if(!items?.length)return null
  return <details className="lg-shared-comments" open={initiallyOpen}><summary>{t('Комментарии по заявке')} · {items.length}</summary>
    <ul>{items.map((item,i)=><li key={item.createdAt+'-'+i}><time dateTime={item.createdAt}>{date(item.createdAt)}</time><p dir="auto">{item.body}</p></li>)}</ul>
    {items.length===20&&<small>{t('Показаны последние 20 комментариев.')}</small>}
  </details>
}
