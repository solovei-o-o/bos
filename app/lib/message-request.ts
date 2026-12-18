import type {Room,FixedRoom} from './team.ts'

export type MessageRequest={name:string;text:string;room?:Room}
const groups:Record<FixedRoom,string[]>={
  general:['general','загальний','общий','команді','команде','team','צוות','כללי'],
  buying:['buying','media buying','медіабаїнг','медіабаінг','баїнг','медиабаинг','баинг','רכש מדיה'],
  finance:['finance','фінанси','фінансовий','финансы','финансовый','כספים'],
  tech:['tech','технічний','технический','טכני'],
  calls:['calls','дзвінки','звонки','שיחות'],
  garage:['garage','garage doors'],adu:['adu'],
  operations:['operations','операційний','операционный','תפעול'],
  management:['management','project management','менеджмент','ניהול'],
}
const prefix=/^(?:(?:напиши|надішли|відправ|підготуй|отправь|подготовь)\s+(?:(?:повідомлення|сообщение)\s+)?(?:(?:для|у|в|до)\s+)?(?:(?:чат|канал|групу|группу)\s+)?|(?:message|dm|text|write to|write a message to|send a message to|draft a message to)\s+|(?:כתוב|שלח)\s+(?:הודעה\s+)?ל[-־ ]?)/iu
const reserved=/^(?:листа?|письмо|пост|текст|план|звіт|таск|звітність|копірайт|задач[уіы]|воронк[уа]|код|мені|мне|an? |the |me |мейл|email|e-mail|מייל)(?:\s|$|:)/iu
export function personKey(s:string){
  const key=s.trim().replace(/^@/u,'').normalize('NFKC').toLowerCase()
  if(/^(?:дан[ау]?|dan)$/u.test(key))return 'dan'
  if(/^(?:власник[ау]?|овнер[ау]?|owner|founder)$/u.test(key))return 'founder'
  return key
}
// Only carry a human's explicit addressee and exact draft. This never creates
// a send request. Ambiguous or unavailable names require a visible selection.
export function messageRequest(text:string):MessageRequest|undefined{
  const q=text.trim(),start=prefix.exec(q)
  if(!start||q.length>4000)return
  const remaining=q.slice(start[0].length).trim()
  if(!remaining||reserved.test(remaining)||/^(?:підготуй|подготовь)(?!\s+(?:повідомлення|сообщение))/iu.test(q))return
  const parts=/^([^\n,:]{1,96}?)(?:\s*[:,\n]\s*|\s+[—–-]\s+)([\s\S]*)$/u.exec(remaining)
  const one=/^(@?[\p{L}\p{M}\p{N}_.ʼ'’#-]+)(?:\s+([\s\S]+))?$/u.exec(remaining)
  const pair=parts??one
  if(!pair||pair[1].includes('@')&&!pair[1].startsWith('@'))return
  const name=pair[1].trim()
  if(!name)return
  const key=personKey(name.replace(/^#/u,''))
  const group=!name.startsWith('@')&&(Object.keys(groups) as FixedRoom[]).find(id=>groups[id].includes(key))
  const room=group||undefined
  // Require an address signal for free-form verbs like "write" so a request
  // to draft copy or make a lead does not accidentally open a conversation.
  if(!parts&&!room&&!name.startsWith('@')&&key!=='dan'&&key!=='founder'&&
    !/(?:повідомлення|сообщение|message|dm |text |הודעה|чат\s)/iu.test(start[0]))return
  return {name,text:(pair[2]??'').trim(),...(room?{room}:{})}
}
