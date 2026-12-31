import {words,type Language,type Notebook,type Spoken} from '../../lib/journey.ts'
import {readCoreChat,type ChatMessage} from '../core-chat.ts'
import type {Team} from './access.ts'

export type Line=Spoken&{record?:ChatMessage}
export function timeline(records:ChatMessage[],book:Pick<Notebook,'clearedAt'|'thread'>,lang:Language){
  const lines:Line[]=[...book.thread]
  const t=words(lang)
  for(const row of records.slice().reverse()){
    if(book.clearedAt&&row.createdAt<=book.clearedAt)continue
    const closed=row.automation==='cancelled'||row.automation==='expired'
    const text=row.reply??(closed?t('Запит закрито.','Запрос закрыт.','This request is closed.','הבקשה נסגרה.'):
      t('Очікую відповіді.','Жду ответа.','Waiting for a reply.','ממתין לתשובה.'))
    lines.push({who:'me',text:row.prompt,time:row.createdAt},
      {who:'pilot',text,time:row.answeredAt??row.createdAt,record:row})
  }
  return lines.sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))
}

// Read projection only: never duplicate CRM, balance or external responses
// into an employee's model history. Each source rechecks its current access.
export async function assistantLog(t:Team,book:Notebook,lang:Language,cursor?:{before:string;beforeId:string}){
  const page=await readCoreChat(t.db,t.actor,cursor)
  return {messages:timeline(page.messages,cursor?{clearedAt:book.clearedAt,thread:[]}:book,lang),
    older:page.next&&(!book.clearedAt||page.next.before>book.clearedAt)?page.next:null}
}
