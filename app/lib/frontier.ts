// Bounded capabilities shared by the in-product control room and the worker.
// There is intentionally no generic fetch, command, user, text or SQL argument.
export const areas=['work','sales','traffic'] as const
export const clients=['codex','claude','openclaw','hermes','qwencode','mcp'] as const
export const choices=['tasks','intake','callbacks','sources'] as const
export const periods=[5,15,30] as const
export type Area=typeof areas[number]
export type Client=typeof clients[number]
export type Choice=typeof choices[number]
export type Decision='opened'|'dismissed'
export const clientName:Record<Client,string>={codex:'Codex',claude:'Claude Code',openclaw:'OpenClaw',hermes:'Hermes Agent',qwencode:'Qwen Code',mcp:'MCP'}
export type Activity={id:string;client:Client;area:Area;at:number;reviewed:number|null;
  action:'read'|Choice;decision:Decision|null}
export type Grant={id:string;lastRead?:Pick<Receipt,'at'|'area'>|null;protocol:'BOS1'|'BOS2';client:Client;areas:Area[];created:number;expires:number;uses:number;allowReview:boolean}
export type Receipt=Pick<Activity,'client'|'area'|'at'>
export type Control={at:number;reads?:Receipt[];grants:Grant[];events:Activity[];ready:boolean;blocked:null|'pin'|'settings'|'session';areas:Area[]}
export type Counts={open:number;due:number;late:number;blocked:number;doneDueToday:number}
export const entry='/api/team/frontier'
export const signal='bos:frontier'
export const changed='bos:frontier-updated'
export const requestFrontier=(part:'apps'|'agents'|'activity'|'report'|'handoff'|'salesReport'|'trafficReport'='apps')=>
  !window.dispatchEvent(new CustomEvent(signal,{detail:part,cancelable:true}))
// Recognise whole questions only. A quoted question inside a note or a
// colleague's message must never navigate, read or receive a workspace ID.
export function waitingRequest(raw:string){
  const q=raw.toLowerCase().trim().replace(/[.!?…]+$/u,'').replace(/\s+/gu,' ')
  return /^(?:\/waiting|(?:покажи |відкрий )?(?:хто (?:ще )?чекає (?:на відповідь|відповіді)|кому (?:ми |я )?(?:ще )?не відпові(?:ли|ла|в)|(?:клієнт(?:и|ів)|діалоги|заявки) без відповіді)|(?:покажи |открой )?(?:кто (?:ещё |еще )?жд[её]т ответа|кому (?:мы |я )?(?:ещё |еще )?не ответил[аи]?|(?:клиент(?:ы|ов)|диалоги|заявки) без ответа)|(?:show |open )?(?:unanswered (?:clients|conversations|messages)|who(?:'s| is) (?:still )?waiting (?:for (?:a |our |my ))?(?:reply|response)|clients waiting for a reply)|מי (?:עדיין )?מחכה לתשובה|שיחות ללא מענה)$/u.test(q)
}
export function localCommand(raw:string){
  const v=raw.trim().toLowerCase().replace(/[.!?]+$/u,'')
  if(waitingRequest(raw))return !window.dispatchEvent(new CustomEvent('ym:native-intent',{detail:'waiting',cancelable:true}))
  if(/^\/(3d|space|core3d)$/u.test(v))return !window.dispatchEvent(new CustomEvent('ym:native-intent',{detail:v==='/core3d'?'core3d':'space',cancelable:true}))
  const replay=/^(?:\/(?:replay|playback)|(?:покажи |відкрий |открой |open )?(?:повтор дій команди|повтор команди|плейбек|повтор действий команды|team playback|שחזור פעולות הצוות))$/u.test(v)
  if(replay)return !window.dispatchEvent(new CustomEvent('ym:native-intent',{detail:'playback',cancelable:true}))
  const pane=/^\/(clients?|service|trading|suite|team|calendar|plan|mail|studio|aio|adspower|locker)$/u.exec(v)?.[1]
  if(pane)return !window.dispatchEvent(new CustomEvent('ym:native-intent',{detail:/^clients?$/u.test(pane)?'service':pane,cancelable:true}))
  if(/^(?:\/(?:bos|apps|google)|(?:відкрий |открой |open )?(?:мої інструменти|мои инструменты|my apps|bos|інтеграції|интеграции|integrations|היישומים שלי))$/u.test(v))return requestFrontier('apps')
  if(/^(?:\/(?:mcp|agents)|(?:підключи|підключити|подключи|подключить|connect|חיבור) (?:claude code|codex|mcp|особистого агента|личного агента|my agent)|skydive)$/u.test(v))
    return requestFrontier('agents')
  if(/^(?:\/(?:inbox|updates)|оновлення агентів|обновления агентов|agent updates|עדכוני סוכנים)$/u.test(v))return requestFrontier('activity')
  if(/^(?:\/(?:traffic|tracker|ads)|(?:покажи |дай (?:мені )?|show |покажи мне )?(?:звіт по трафіку|звіт про трафік|статистика трафіку|апдейт по трафіку|отч[её]т по трафику|сводк[ау] по трафику|traffic summary|traffic report|ad performance|דוח תנועה|דוח קמפיינים))$/u.test(v))return requestFrontier('trafficReport')
  if(/^(?:\/(?:sales|leads|crm)|(?:покажи |дай (?:мені )?|show |покажи мне )?(?:звіт (?:по лідах|про продажі)|апдейт по (?:лідам|лідах)|зведення по заявках|сводк[ау] по (?:лидам|заявкам)|sales summary|sales report|дוח מכירות))$/u.test(v))return requestFrontier('salesReport')
  if(/^(?:\/(?:pulse|report)|звіт|зведення|сводк[ау]|report)$/u.test(v))return requestFrontier('report')
  return false
}
