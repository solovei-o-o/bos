import {dayOffset,validDate} from '../../../../lib/utc-day.ts'

export type TaskDraft={title:string;lines?:string[];due?:string;priority?:'urgent'|'focus'}

// An explicit self-task command is a local form initializer. The parser does
// not read transcripts, execute actions, try to assign others, or rewrite a
// quoted task title. Scope, date and priority remain visible for confirmation.
const verb=/^(?:\/task|(?:створи|створити|додай|додати|постав|поставити|создай|создать|добавь|добавить|поставь|поставить)(?:\s+(?:мені|собі|мне|себе))?\s+(?:завдання|задачу|таск)|(?:new|create|add|make)(?:\s+(?:me|a|me a))?\s+(?:task|to-do)|(?:צור|הוסף|צרי|הוסיפי)(?:\s+לי)?\s+משימה)(?=$|[\s:])/iu
const other=/^(?:@|для\s+|кому\s|for\s+(?!me\b)|assign\s+|עבור\s)/iu
const modifiers=/^(?:(?:мені|собі|для\s+себе|мне|себе|for\s+me|לי)|(?:(?:на|до|due|for|by)\s+)?(?:сьогодні|сегодня|завтра|today|tomorrow|היום|להיום|מחר|למחר|\d{4}-\d\d-\d\d)|термінов[оеу]|срочн(?:о|ую)|важлив[оеу]|важн(?:о|ую)|urgent|asap|focus|important|דחוף|חשוב|!!|!)(?=$|[\s,:])/iu

export function taskIntent(value:string,today:string):TaskDraft|undefined{
  const trimmed=value.trim()
  const lead=verb.exec(trimmed)
  if(!lead)return
  if(trimmed.length>900)return lead[0].startsWith('/')?{title:trimmed.slice(5).trim()}:undefined
  const rest=trimmed.slice(lead[0].length).trim()
  let title=rest,priority:TaskDraft['priority'],due:string|undefined
  for(let n=0;n<4;n++){
    const chunk=modifiers.exec(title)?.[0]
    if(!chunk)break
    const word=chunk.toLowerCase().split(/\s+/).at(-1)!
    if(/^(?:термін|сроч|важ|urgent|asap|focus|important|דחוף|חשוב|!)/u.test(word)){
      const mode=/^(?:важ|focus|important|חשוב|!$)/u.test(word)?'focus':'urgent'
      if(priority&&priority!==mode)return {title:rest}
      priority=mode
    }else if(!/^(?:мені|собі|мне|себе|me|לי)$/u.test(word)){
      const key=/^\d/u.test(word)?word:/^(?:завтра|tomorrow|ל?מחר)$/u.test(word)?dayOffset(today,1):today
      if(!validDate(key)||!key.startsWith('20')||due&&key!==due)return {title:rest}
      due=key
    }
    title=title.slice(chunk.length).trim().replace(/^,\s*/,'')
  }
  if(other.test(title)&&!lead[0].startsWith('/'))return
  return {title:title.replace(/^[:–—]\s*/,''),priority,due}
}
