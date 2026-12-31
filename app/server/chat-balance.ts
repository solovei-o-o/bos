import { financeCurrencies, type FinanceCurrency } from '../components/corporate/finance-types.ts';
import type { ResolvedSiteActor } from './accounts.ts';
import type { ChatLocale } from './core-chat-facts.ts';

type Kind='ad_credit'|'ad_debit';
type Channel={id:string;title:string};
type Parsed={kind:Kind;amountMinor?:number;currency?:FinanceCurrency;buyer?:string;reference?:string;bookedOn?:string};
type Entry={buyer:string;channel:string;nodeId:string;amountMinor:number;currency:string;bookedOn:string;reference:string};
type Draft=Parsed & {bookedOn:string;channels:Channel[];nodeId?:string;possibleEntries?:Entry[]};
type Decision={id:string;state:string;reviewPath:string;entryId?:string};
export type ChatBalanceFields={balanceDraft?:Draft;balanceDecision?:Decision};

const credit=/^(?:внес[иі]|внести|пополн[ияь]|поповн[иі]|добав[ьи]|додай|зачисл[иья]|зарахуй|запиши|врахуй|учти|(?:credit|add|record|log|top[ -]?up)\b|הוסף|הוסיפו|זכה|זכו|רשום)/iu;
const debit=/^(?:спиш[иі]|списать|списати|відніми|вычти|(?:debit|deduct|subtract)\b|הפחת|הפחיתו|חייב)/iu;
const balance=/(?:баланс|\bbalance\b|יתרת?)/iu;
const ads=/(?:ба[ийіїы]+нг|бае[р]|бай[еє]р|реклам|медіаба|медиаба|\b(?:ad(?:s|vertising)?|media\s*buying|buying|buyer|meta|google|facebook)\b|רכש\s*מדיה|פרסום|מודעות)/iu;
const otherPurpose=/(?:\b(?:bank|iban|wire|card|transfer|withdraw|refund|simulate)\b|бан[кч]|карт[ыуі]|перевод|переказ|העבר|בנק|כרטיס)/iu;
const conditional=/(?:^|[^\p{L}])(?:if|unless|whether|maybe|provided|after approval|when approved|если|возможно|после одобрения|якщо|після погодження|אם|אחרי אישור)(?!\p{L})/iu;
const buyerLabels=new Set(['buyer','баер','байер','баєр','байєр','קניין']);
const fieldsPattern=/(?:^|[\s;,])(buyer|баер|байер|баєр|байєр|קניין|reference|ref|основание|документ|підстава|אסמכתא)\s*[:=]\s*([^;\n,]*)/giu;

function commandParts(raw:string){
  const buyers:string[]=[],references:string[]=[];
  let body=raw.normalize('NFKC').replace(fieldsPattern,(_match:string,label:string,value:string)=>{
    (buyerLabels.has(label.toLowerCase())?buyers:references).push(value.trim());
    return ' ';
  }).trim();
  // The short buyer notation is used next to a signed advertising credit, e.g. Meta Ads (Daniel) +1k$ balance.
  const compactBuyer=body.match(/\(([\p{L}][\p{L}\p{M} .’'-]{0,79})\)(?=\s*\+\s*(?:[$€£₪₴]\s*)?\d)/u);
  if(compactBuyer){
    buyers.push(compactBuyer[1].trim());
    body=body.replace(compactBuyer[0],' ');
  }
  return {body,buyer:buyers.length===1&&buyers[0].length<=80?buyers[0]||undefined:undefined,
    reference:references.length===1&&references[0].length<=140?references[0]||undefined:undefined};
}

export function parseBalanceCommand(raw:string):Parsed|null{
  const {body,buyer,reference}=commandParts(raw);
  const action=body.replace(/^(?:пожалуйста|будь ласка|please|נא)[,\s]+/iu,'');
  if(!balance.test(action)||!ads.test(action)||otherPurpose.test(action)||conditional.test(action)||/[?？]/u.test(action)||raw.includes('CRM task ID:'))return null;
  const compact=buyer&&/^(?:(?:in[ -]house|media) buying\s+)?(?:meta(?: ads)?|google(?: ads)?|facebook(?: ads)?)\s+\+\s*(?:[$€£₪₴]\s*)?\d[\d.,\s]*(?:[kк])?\s*(?:[$€£₪₴]|[A-Z]{3})?\s+balance$/iu.test(action);
  const recordedDebit=/^(?:record|log)\s+(?:(?:an?|the)\s+)?debit\b/iu.test(action);
  const kind:Kind|null=debit.test(action)||recordedDebit?'ad_debit':credit.test(action)||compact?'ad_credit':null;
  if(!kind)return null;
  const dates=[...action.matchAll(/(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/gu)];
  if(dates.length>1)return null;
  const bookedOn=dates[0]?.[0];
  // Mask by source ranges before reading money. A reference can be identical to the amount.
  const money=bookedOn?action.replace(bookedOn,' '):action;
  const numbers=[...money.matchAll(/(?<![\p{L}\d.,])([\d]+(?:[\u0020,]\d{3})*(?:[.,]\d{1,2})?)\s*([kк])?(?![\p{L}\d.,])/giu)];
  let amountMinor:number|undefined;
  if(numbers.length===1 && !(kind==='ad_credit' && /[−-]\s*[$€£₪₴]?\s*$/.test(money.slice(0,numbers[0].index)))){
    const value=numbers[0][1].replace(/ (?=\d)/g,'').replace(/,(?=\d{3}(?:,|\.|$))/g,'').replace(',','.');
    const minor=Math.round(Number(value)*(numbers[0][2]?100000:100));
    if(Number.isSafeInteger(minor)&&minor>0&&minor<=100_000_000_000)amountMinor=minor;
  }
  const units=financeCurrencies.filter(c=>new RegExp('(?<![A-Z])'+c+'(?![A-Z])','iu').test(money));
  // A bare dollar sign can mean CAD or AUD; ask the person which currency was used.
  for(const [mark,code] of [['€','EUR'],['£','GBP'],['₪','ILS'],['₴','UAH']] as const)if(money.includes(mark)&&!units.includes(code))units.push(code);
  return {kind,amountMinor,currency:units.length===1?units[0]:undefined,buyer,reference,bookedOn};
}
const copy={
  uk:{draft:'Для зміни рекламного балансу перевір суму, валюту, канал, баєра та підставу. Після перевірки можна підтвердити запис.',owner:'Зміни рекламного балансу підтверджує власник.',review:'Перевір підготовлений запис і підтвердь його.',applied:'Зміну балансу зафіксовано.',closed:'Запит закрито.'},
  ru:{draft:'Для учёта изменения рекламного баланса проверьте сумму, валюту, канал, баера и основание. Затем подтвердите запись здесь.',owner:'Запись рекламного баланса подтверждает владелец. Передайте ему сумму, валюту, канал, баера и основание.',review:'Запись подготовлена. Проверьте реквизиты и подтвердите её в этом чате.',applied:'Изменение рекламного баланса записано в CRM.',closed:'Решение по этой записи закрыто. Проверьте его статус перед новой записью.'},
  en:{draft:'To record an ad balance change, check the amount, currency, channel, buyer and reference. You can then confirm the entry here.',owner:'The owner confirms ad balance entries. Send them the amount, currency, channel, buyer and reference.',review:'The entry is ready for review. Check the details and confirm it here.',applied:'The ad balance change was recorded in the CRM.',closed:'Review for this entry has closed. Check its status before starting a new entry.'},
  he:{draft:'כדי לרשום שינוי ביתרת הפרסום, בדקו את הסכום, המטבע, הערוץ, הקניין והאסמכתא. לאחר מכן ניתן לאשר כאן.',owner:'בעל החשבון מאשר רישום יתרות פרסום. מסרו לו את הסכום, המטבע, הערוץ, הקניין והאסמכתא.',review:'הרישום מוכן לבדיקה. בדקו את הפרטים ואשרו כאן.',applied:'השינוי ביתרת הפרסום נרשם במערכת.',closed:'הבדיקה לרישום זה הסתיימה. בדקו את המצב לפני רישום חדש.'},
};
export function balanceLocale(text:string,locale:ChatLocale|null){return locale??(/[\u0590-\u05ff]/u.test(text)?'he':/[А-яЇІЄҐіїєґ]/u.test(text)?'ru':'en');}
export function balanceAnswer(text:string,locale:ChatLocale|null,isOwner:boolean,state?:string){
  const c=copy[balanceLocale(text,locale)];
  return !isOwner?c.owner:!state?c.draft:state==='pending'?c.review:state==='applied'?c.applied:c.closed;
}
export async function balanceChannels(db:D1Database,a:ResolvedSiteActor){
  return (await db.prepare("SELECT id,title FROM lg_core_nodes WHERE workspace_id=? AND parent_id='media' ORDER BY title,id").bind(a.workspaceId).all<Channel>()).results;
}
export function draftFrom(parsed:Parsed,prompt:string,date:string,channels:Channel[]):Draft{
  const text=commandParts(prompt).body.toLowerCase();
  const words=(v:string)=>v.split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ');
  const normalized=' '+words(text)+' ';
  const matched=channels.filter(ch=>[ch.id,ch.title].some(v=>normalized.includes(' '+words(v.toLowerCase())+' ')));
  return {...parsed,bookedOn:parsed.bookedOn??date.slice(0,10),channels,...(matched.length===1?{nodeId:matched[0].id}:{})};
}

type Message={id:string;prompt:string;reply:string|null;createdAt:string;source:string|null;intent:string|null;locale:ChatLocale|null};
export function balanceMessage(m:Message){
  // Keep genuine historic agent replies intact. Offer the owner a correction for the old generic capability refusal.
  return m.intent==='ad_balance'||m.intent==='ad_balance_review'||m.intent===null&&m.source==='aios'&&/^I (?:cannot|can’t|can't) (?:perform|process) financial transactions/i.test(m.reply??'')&&parseBalanceCommand(m.prompt)!==null;
}
export async function presentBalances<T extends Message>(db:D1Database,a:ResolvedSiteActor,messages:T[]):Promise<Array<T & ChatBalanceFields>>{
  if(a.appRole!=='owner'||!messages.some(balanceMessage))return messages;
  // The review marker is written only after prepareDecision verifies the exact ad posting digest.
  // A same-ID ordinary expense proposal must never be presented as an advertising balance receipt.
  const ids=messages.filter(m=>m.intent==='ad_balance_review').map(m=>m.id);
  const [channels,decisions]=await Promise.all([balanceChannels(db,a),db.prepare(`SELECT d.id,b.id AS entryId,CASE
    WHEN d.state='applied' AND b.id IS NULL THEN 'unconfirmed'
    WHEN d.state='pending' AND d.expires_at<=strftime('%Y-%m-%dT%H:%M:%fZ','now') THEN 'expired'
    WHEN d.state='processing' AND julianday(d.updated_at)<julianday('now')-120.0/86400 THEN 'unconfirmed'
    ELSE d.state END AS state FROM lg_core_owner_decisions d
    LEFT JOIN lg_ad_balance_changes b ON b.workspace_id=d.workspace_id AND b.request_id=d.id AND b.created_by=d.owner_id
    WHERE d.workspace_id=? AND d.owner_id=? AND d.kind='book' AND d.id IN (SELECT value FROM json_each(?))`)
    .bind(a.workspaceId,a.userId,JSON.stringify(ids)).all<{id:string;state:string;entryId:string|null}>()]);
  const receipts=new Map(decisions.results.map(r=>[r.id,{id:r.id,state:r.state,reviewPath:'/core?tab=chat&decision='+r.id,...(r.state==='applied'&&r.entryId?{entryId:r.entryId}:{})}]));
  const drafts=new Map<string,Draft>();
  for(const m of messages){
    if(!balanceMessage(m)||receipts.has(m.id))continue;
    const parsed=parseBalanceCommand(m.prompt);
    if(parsed)drafts.set(m.id,draftFrom(parsed,m.prompt,m.createdAt,channels));
  }
  // One bounded result per input draft. Compare only observed advertising entries in this workspace.
  const criteria=Array.from(drafts).filter(([,d])=>d.amountMinor!==undefined).map(([id,d])=>({
    id,day:d.bookedOn,delta:d.kind==='ad_debit'?-d.amountMinor!:d.amountMinor,
    buyer:d.buyer?.toLowerCase(),node:d.nodeId,currency:d.currency,
  }));
  if(criteria.length){
    const result=await db.prepare(`WITH requested AS (
      SELECT json_extract(value,'$.id') id,json_extract(value,'$.day') day,json_extract(value,'$.delta') delta,
        json_extract(value,'$.node') node,json_extract(value,'$.buyer') buyer,json_extract(value,'$.currency') currency
      FROM json_each(?))
      SELECT q.id,(SELECT json_group_array(json_object('buyer',candidate.buyer,'channel',candidate.channel,'nodeId',candidate.node_id,
        'amountMinor',abs(candidate.delta_minor),'currency',candidate.currency,'bookedOn',candidate.booked_on,'reference',candidate.reference))
        FROM (SELECT b.buyer,n.title AS channel,b.node_id,b.delta_minor,b.currency,b.booked_on,b.reference
          FROM lg_ad_balance_changes b JOIN lg_core_nodes n ON n.workspace_id=b.workspace_id AND n.id=b.node_id
          WHERE b.workspace_id=? AND b.booked_on=q.day AND b.delta_minor=q.delta
            AND (q.node IS NULL OR b.node_id=q.node) AND (q.buyer IS NULL OR b.buyer_key=q.buyer)
            AND (q.currency IS NULL OR b.currency=q.currency)
          ORDER BY b.created_at DESC,b.id DESC LIMIT 3) candidate) entries
      FROM requested q`).bind(JSON.stringify(criteria),a.workspaceId).all<{id:string;entries:string}>();
    for(const row of result.results){
      const entries=JSON.parse(row.entries) as Entry[],draft=drafts.get(row.id);
      if(draft&&entries.length)draft.possibleEntries=entries;
    }
  }
  return messages.map(m=>{
    const receipt=receipts.get(m.id),draft=drafts.get(m.id);
    if(!receipt&&!draft)return m;
    return {...m,...(m.source==='crm'?{reply:balanceAnswer(m.prompt,m.locale,true,receipt?.state)}:{}),
      ...(receipt?{balanceDecision:receipt}:{balanceDraft:draft})};
  });
}
