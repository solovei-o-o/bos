// Deliberately closed catalog. No parameterized table names or user rows.
// Shared by the read-only owner view and the offline install documentation.
import {resolveSiteActor} from '../core.mjs'
import {permit} from '../rooms/base.mjs'
import edition from '../../package.json' with {type:'json'}
import {schemaPage,schemaBrowser} from './structure-view.mjs'
export const schemaRoot='/api/bos/finance/schema'
export const sections=[
 ['journal','Журнал Finance','Finance journal','Журнал Finance','יומן כספים',['bos_fin_events','bos_fin_legs','bos_fin_feed']],
 ['payments','Запити й оплати','Requests & payments','Запросы и оплаты','בקשות ותשלומים',['lg_team_requests','lg_ap_cases','lg_ap_entries','lg_ap_periods','lg_ap_proof','lg_ap_trail']],
 ['core','Core та бюджети','Core & budgets','Core и бюджеты','ליבה ותקציבים',['lg_core_finance_entries','lg_core_budget_versions','lg_core_payment_versions','lg_corporate_cash_movements']],
 ['wallets','Гаманці','Wallets','Кошельки','ארנקים',['lg_team_wallets','lg_team_transfers','lg_wallet_links','lg_wallet_orders']],
 ['media','Витрати на трафік','Media costs','Расходы на трафик','עלויות פרסום',['lg_spend','lg_team_traffic_costs','lg_buyer_funding_sources','lg_buyer_funding_topups','lg_ad_balance_changes','lg_buyer_spend_changes','lg_buyer_spend_seen','lg_traffic_report_events','lg_traffic_report_seen']],
 ['sales','Пов’язані продажі','Related sales','Связанные продажи','מכירות קשורות',['lg_sold_orders','lg_sales_results','lg_feedback','lg_leads']]
]
export function dictionary(db){
  const field=v=>{
    if(typeof v!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,100}$/.test(v))throw Error('Missing schema identifier')
    return v
  }
  return sections.map(([id,uk,en,ru,he,tables])=>({id,labels:{uk,en,ru,he},tables:tables.map(name=>{
    const keys=db.prepare('PRAGMA foreign_key_list("'+field(name)+'")').all()
    const columns=db.prepare('PRAGMA table_info("'+field(name)+'")').all().map(c=>({
      pos:Number(c.cid)+1,name:field(c.name),type:field(c.type||'ANY'),primary:Number(c.pk),required:!!c.notnull,
      references:keys.filter(x=>x.from===c.name).map(x=>field(x.table)+(x.to?'.'+field(x.to):''))
    }))
    if(!columns.length)throw Error('Schema incomplete')
    return {name,columns}
  })}))
}
export async function inspect(req,env){
  const actor=await resolveSiteActor(req,env)
  permit(actor.appRole==='owner'&&req.method==='GET')
  await actor.validate(env.DB)
  const {pathname,searchParams}=new URL(req.url)
  const deliver=(body,type)=>new Response(body,{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}})
  if(pathname===schemaRoot+'.js')return deliver(schemaBrowser,'text/javascript')
  const rows=dictionary(env.DB.handle)
  if(pathname===schemaRoot+'.json')return deliver(JSON.stringify({version:edition.version,groups:rows}),'application/json')
  return deliver(schemaPage(rows,searchParams.get('lang'),false),'text/html')
}
