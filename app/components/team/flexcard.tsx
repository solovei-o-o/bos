import {useState} from 'react'
import {ArrowLeft,ArrowUpRight,Check,CreditCard,Eye,Landmark,RefreshCw,ShieldCheck,Wallet} from 'lucide-react'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
import {Pagination,State,useAction,useLoad,send} from './tools'
import './flexcard.css'

type Tab='cards'|'transactions'|'accounts'|'wallets'
type Row={ref?:string;last4?:string;status?:string;amount?:string;currency?:string;kind?:string;system?:string;daily?:string;used?:string;local?:string;localCurrency?:string;balance?:string;available?:string;at?:string;reversal?:boolean;shared?:boolean}
type Snapshot={owner:boolean;asOf:string;canShare?:boolean;revision?:string;route?:string;error?:string;last4?:string;rows?:Row[];more?:boolean}
const mask=(v?:string)=>'•••• '+(v||'—')
const label=(v?:string)=>v?.replaceAll('_',' ')||'—'
const money=(n?:string,c?:string)=>n!=null?n+(c?' '+c:''):'—'
const endpoint='/api/bos/flexcard'
export default function FlexCard(){
  const {locale}=useI18n(),w=words(locale)
  const [view,change]=useState<Tab>('cards'),[page,move]=useState(0),[selected,select]=useState<{ref:string;batch:number}>()
  const url=endpoint+'?view='+view+'&page='+page+(view==='transactions'&&selected?'&batch='+selected.batch+'&card='+selected.ref:'')
  const query=useLoad<Snapshot>(url,120000),data=query.data,action=useAction(query.retry)
  const show=(next:Tab,n=0)=>{change(next);move(n);action.clear()}
  const cards=w('Картки','Карты','Cards','כרטיסים'),tx=w('Операції','Операции','Transactions','פעולות')
  const tabs=[{key:'cards',name:cards,icon:CreditCard},{key:'accounts',name:w('Рахунки BIN','Счета BIN','BIN accounts','חשבונות BIN'),icon:Landmark},
    {key:'wallets',name:w('Гаманці','Кошельки','Wallets','ארנקים'),icon:Wallet}] as const
  const allowed=w('Відкрити фінансисту','Открыть финансисту','Share with finance','שיתוף עם כספים')
  const unshare=w('Закрити фінансисту','Закрыть финансисту','Remove finance access','ביטול גישה לכספים')
  const retry=w('Оновити','Обновить','Refresh','רענון')
  function share(r:Row){
    const confirm=(r.shared?unshare:allowed)+' · '+mask(r.last4)+'?\n'+w('Зміна стосується маскованої картки, лімітів та її операцій у bOS.','Изменение касается маски карты, лимитов и её операций в bOS.','This changes access to this masked card, its limits and its transactions in bOS.','השינוי נוגע לכרטיס המוסתר, למגבלות ולפעולות שלו בתוך bOS.')
    if(window.confirm(confirm))void action.run(()=>send(url,{ref:r.ref,revision:data?.revision,share:!r.shared}),w('Видимість змінено','Видимость изменена','Visibility updated','הגישה עודכנה'))
  }
  return <section className="ym-stack fc-view" aria-label="FlexCard">
    <div className="ym-card ym-stack">
      <div className="fc-line">
        <h2><CreditCard size={22}/> FlexCard</h2>
        <button type="button" className="ym-btn" disabled={action.busy} onClick={query.retry}><RefreshCw size={15}/>{retry}</button>
      </div>
      <p className="ym-muted"><ShieldCheck size={16}/> {w('Лише перегляд. Один баланс BIN може обслуговувати кілька карток.','Только просмотр. Баланс BIN может быть общим для нескольких карт.','Read only. Multiple cards can share one BIN balance.','לצפייה בלבד. מספר כרטיסים יכולים לחלוק יתרת BIN אחת.')}</p>
      {view==='transactions'?<div className="fc-line"><button type="button" className="ym-btn" onClick={()=>show('cards',selected?.batch)}><ArrowLeft size={16}/>{cards}</button><b>{tx} · <bdi>{mask(data?.last4)}</bdi></b></div>:
        data?.owner&&<div className="fc-tabs">{tabs.map(t=><button type="button" className="ym-btn" disabled={action.busy} key={t.key} aria-pressed={t.key===view} onClick={()=>show(t.key)}><t.icon size={16}/>{t.name}</button>)}</div>}
      {data&&<div className="fc-line"><small>{new Date(data.asOf).toLocaleString(locale)}{data.route&&' · Cloudflare '+(data.route==='relay'?'Worker · IPv4':data.route==='gateway'?'Gateway':'Worker')}</small>
        {data.owner&&<a href="https://flexcard.cards/cards/cards/" target="_blank" rel="noopener noreferrer">FlexCard <ArrowUpRight size={14}/></a>}</div>}
      <State query={query}/>{action.feedback}
      {data?.error&&<p role="alert" className="ym-warning">{data.error==='rate'?w('Зачекай хвилину й онови.','Подожди минуту и обнови.','Wait a minute and refresh.','המתינו דקה ורעננו.'):
        data.error==='restricted'||data.error==='auth'?w('FlexCard відхилив запит. Власнику варто перевірити дозвіл API та вихідний IP.','FlexCard отклонил запрос. Проверьте права ключа и исходящий IP.','FlexCard denied access. The owner should check the key and egress IP.','הגישה נדחתה. יש לבדוק הרשאות וכתובת IP יוצאת.'):
        w('Не вдалося отримати зведення FlexCard.','Сводка FlexCard недоступна.','Could not retrieve the FlexCard summary.','לא ניתן לקבל נתונים מ־FlexCard.')}</p>}
      {data?.rows?.length===0&&<p role="status">{!data.owner&&view==='cards'?w('Власник ще не відкрив картки на цій сторінці.','Владелец ещё не открыл карты на этой странице.','No cards on this page have been shared with you.','לא שותפו איתך כרטיסים בעמוד זה.'):w('Записів немає','Записей нет','No records','אין רשומות')}</p>}
    </div>
    {data?.rows&&<>
      {view==='cards'?<div className="fc-grid">{data.rows.map(r=><article className="ym-card" key={r.ref}>
        <div className="fc-line"><small>{r.system||'FlexCard'}</small><small>{label(r.status)}</small></div>
        <bdi dir="ltr">{mask(r.last4)}</bdi>
        <p>{w('Використано за день','За день','Daily usage','ניצול יומי')} <bdi dir="ltr">{money(r.used)} / {money(r.daily)}</bdi></p>
        <div className="fc-line">
          <button type="button" disabled={action.busy} className="ym-btn" onClick={()=>{select({ref:r.ref!,batch:page});show('transactions')}}><Eye size={16}/>{tx}</button>
          {data.owner&&data.canShare&&<button type="button" className="ym-btn" disabled={action.busy} onClick={()=>share(r)}>{r.shared&&<Check size={14}/>}{r.shared?unshare:allowed}</button>}
        </div>
      </article>)}</div>:<div className="ym-card fc-data">
        {data.rows.map((r,i)=><div className="fc-line" key={i}>
          <div><strong>{label(r.kind)}</strong><small>{r.at&&new Date(r.at).toLocaleString(locale)} {r.status} {r.reversal&&'↩'}</small></div>
          <div><bdi dir="ltr">{money(view==='transactions'?r.amount:r.balance,r.currency)}</bdi>
            {r.local&&r.localCurrency!==r.currency&&<small dir="ltr">{money(r.local,r.localCurrency)}</small>}
            {r.available!=null&&<small>{w('Доступно','Доступно','Available','זמין')} <bdi dir="ltr">{money(r.available,r.currency)}</bdi></small>}</div>
        </div>)}
      </div>}
      <Pagination page={page+1} more={!!data.more} onPage={n=>move(n-1)}/>
    </>}
  </section>
}
