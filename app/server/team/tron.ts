import {labelFor,readLabel} from './treasury/label.ts'
import {reveal} from './payables/private.ts'
import {providerJson,providerOptions} from './provider.ts';
import {usdtContract} from '../../lib/team.ts';
import {RequestDenied} from '../identity.ts';
import {createHash,randomUUID} from 'node:crypto';
import { z } from 'zod';
import {audit, conflict, fail, forbidden, input, invalid, line, now, parse, unavailable, type Team, type TeamEnv} from './access.ts';

export const usdt=usdtContract;
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const sha256=(data:Uint8Array)=>createHash('sha256').update(data).digest();
const checksum=(data:Uint8Array)=>sha256(sha256(data)).subarray(0,4);
export function validTron(address:string){
  if(address.length!==34||address[0]!=='T')return false;
  let n=BigInt(0);
  for(const char of address){
    const digit=alphabet.indexOf(char);
    if(digit<0)return false;
    n=n*BigInt(58)+BigInt(digit);
  }
  const bytes=Buffer.from(n.toString(16).padStart(50,'0'),'hex');
  return bytes.length===25&&bytes[0]===0x41&&checksum(bytes.subarray(0,21)).equals(bytes.subarray(21));
}
function addressFromLog(hex:string){
  if(!/^0x[\da-f]{40}$/i.test(hex))throw invalid();
  const data=Buffer.from('41'+hex.slice(2),'hex');
  let n=BigInt('0x'+Buffer.concat([data,checksum(data)]).toString('hex')), result='';
  while(n>0){result=alphabet[Number(n%BigInt(58))]+result;n/=BigInt(58);}
  return result;
}
const atomic=z.string().regex(/^(0|[1-9]\d{0,77})$/);
const txid=z.string().regex(/^[\da-f]{64}$/i);
const meta=z.object({fingerprint:z.string().max(4000).optional(),links:z.object({next:z.string().optional()}).optional()});
const page=z.object({success:z.literal(true),meta,data:z.array(z.object({
  type:z.string(),token_info:z.object({address:z.string(),decimals:z.number().int().min(0).max(77),symbol:z.string().optional()}),transaction_id:txid,
})).max(20)});
const logs=z.object({success:z.literal(true),meta,data:z.array(z.object({
  contract_address:z.string(),transaction_id:txid,event_name:z.string().optional(),event_index:z.number().int().nonnegative(),
  block_timestamp:z.number().int().positive(),result:z.unknown(),
})).max(200)});
type Wallet={id:string;address:string;workspace_id:string;contract:string;decimals:number|null;symbol:string|null;cursor:string|null;since:number;until:number|null;through:number|null};
async function grid<T>(path:string,env:TeamEnv,schema:z.ZodType<T>){
  const call=()=>fetch('https://api.trongrid.io/v1/'+path,{...providerOptions,signal:AbortSignal.timeout(9000),
    headers:env.TEAM_TRONGRID_KEY?{'TRON-PRO-API-KEY':env.TEAM_TRONGRID_KEY}:{}});
  if(!env.TEAM_TRONGRID_KEY)await new Promise(resolve=>setTimeout(resolve,1200));
  let response=await call();
  if(response.status===429){
    const wait=Number(response.headers.get('retry-after')||'3');
    if(wait>=0&&wait<=5){
      await response.body?.cancel();
      await new Promise(resolve=>setTimeout(resolve,Math.max(1,wait)*1000));
      response=await call();
    }
  }
  if([403,429].includes(response.status))throw fail(429,'tron_limit','TronGrid тимчасово обмежив запити. Збережені дані залишилися. Спробуйте пізніше.');
  if(!response.ok)throw fail(502,'tron','Не вдалося прочитати TronGrid.');
  return parse(schema,await providerJson(response));
}

// Stable upper bound and identical filters on every page. Check event indexes
// against confirmed logs so two identical transfers in one transaction survive.
export async function readTronPage(w:Wallet,env:TeamEnv,instant=Date.now()){
  const until=w.until??instant;
  if(!validTron(w.address)||!validTron(w.contract))throw invalid();
  const trusted=w.contract===usdt;
  let decimals=trusted?6:w.decimals,symbol=trusted?'USDT':w.symbol;
  const from=Math.max(w.since,(w.through??0)-60*60_000);
  const params=new URLSearchParams({only_confirmed:'true',contract_address:w.contract,limit:'16',
    min_timestamp:String(from),max_timestamp:String(until),order_by:'block_timestamp,desc'});
  if(w.cursor)params.set('fingerprint',w.cursor);
  const path='accounts/'+w.address;
  const history=await grid(path+'/transactions/trc20?'+params,env,page);
  const next=history.meta.fingerprint||null;
  if((history.meta.links?.next&&!next)||next&&next===w.cursor)throw invalid();
  const transfers=[];
  const hashes=new Set<string>();
  for(const row of history.data){
    if(row.type!=='Transfer')continue;
    const token=row.token_info;
    if(token.address!==w.contract||decimals!==null&&token.decimals!==decimals)throw invalid();
    decimals=token.decimals;
    if(!trusted&&!symbol){
      const ticker=token.symbol?.trim()??'';
      // An arbitrary token may claim the USDT name. The UI always shows its
      // contract and never uses the symbol as an accounting or matching key.
      symbol=/^[a-zA-Z0-9._-]{1,18}$/.test(ticker)&&ticker.toUpperCase()!=='USDT'?ticker:'TRC20';
    }
    hashes.add(row.transaction_id.toLowerCase());
  }
  for(const hash of hashes){
    const events=await grid('transactions/'+hash+'/events?only_confirmed=true&limit=200',env,logs);
    if(events.meta.links?.next||events.meta.fingerprint)throw invalid();
    let matched=false;
    for(const event of events.data){
      if(event.contract_address!==w.contract||event.event_name!=='Transfer'||event.transaction_id.toLowerCase()!==hash)continue;
      const log=parse(z.object({from:z.string(),to:z.string(),value:atomic}),event.result);
      const sender=addressFromLog(log.from),recipient=addressFromLog(log.to);
      if(sender!==w.address&&recipient!==w.address)continue;
      if(event.block_timestamp<from||event.block_timestamp>until)throw invalid();
      matched=true;
      if(log.value!=='0')transfers.push({id:hash+'-'+event.event_index,tx:hash,time:event.block_timestamp,sender,recipient,amount:log.value});
    }
    if(!matched)throw invalid(); // Indexer lag must never advance the checkpoint.
  }
  const account=await grid(path+'?only_confirmed=true',env,z.object({success:z.literal(true),
    data:z.array(z.object({trc20:z.array(z.record(z.string(),z.unknown())).optional()})).max(1)}));
  const balance=parse(atomic,account.data[0]?.trc20?.find(row=>w.contract in row)?.[w.contract]??'0');
  return {transfers,next,balance,until,decimals,symbol};
}
export async function syncWallet(db:D1Database,env:TeamEnv,workspace:string,id:string){
  const lease=randomUUID(),stamp=Date.now();
  const w=await db.prepare(`UPDATE lg_team_wallets SET lease=?,lease_until=? WHERE workspace_id=? AND id=?
    AND active=1 AND lease_until<? RETURNING *`).bind(lease,stamp+240000,workspace,id,stamp).first<Wallet>();
  if(!w)throw conflict();
  try{
    const {transfers,next,balance,until,symbol,decimals}=await readTronPage(w,env);
    const batch=transfers.map(x=>db.prepare(`INSERT INTO lg_team_transfers(workspace_id,id,tx,block_time,sender,recipient,amount,contract)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM lg_team_wallets WHERE id=? AND active=1 AND lease=?)
      ON CONFLICT DO NOTHING`).bind(workspace,x.id,x.tx,x.time,x.sender,x.recipient,x.amount,w.contract,w.id,lease));
    batch.push(db.prepare(`UPDATE lg_team_wallets SET through=?,cursor=?,until=?,balance=?,symbol=?,decimals=?,checked=?,error=NULL,lease=NULL,lease_until=0
      WHERE id=? AND lease=? AND active=1`).bind(next?w.through:until,next,next?until:null,balance,symbol,decimals,now(),w.id,lease));
    const results=await db.batch(batch);
    if(!results.at(-1)?.meta.changes)throw conflict();
    return {more:!!next,added:results.slice(0,-1).reduce((n,r)=>n+r.meta.changes,0)};
  }catch(e){
    const limited=e instanceof RequestDenied&&e.status===429;
    await db.prepare("UPDATE lg_team_wallets SET checked=?,error=?,lease=NULL,lease_until=? WHERE id=? AND lease=?")
      .bind(now(),limited?'rate':'sync',limited?Date.now()+60000:0,w.id,lease).run();
    if(limited)throw e;
    throw fail(502,'tron_sync','TronGrid не повернув повні дані. Попередні записи збережено. Спробуйте ще раз.');
  }
}
export async function watchWallets(env:TeamEnv){
  const db=env.DB;
  if(!db)return;
  const due=await db.prepare(`SELECT workspace_id,id FROM lg_team_wallets WHERE active=1 AND lease_until<?
    AND (checked IS NULL OR checked<? OR (cursor IS NOT NULL AND error IS NULL))
    ORDER BY checked ASC,id LIMIT 2`).bind(Date.now(),new Date(Date.now()-300_000).toISOString()).all<{id:string;workspace_id:string}>();
  for(const w of due.results)await syncWallet(db,env,w.workspace_id,w.id).catch(()=>console.warn('Wallet sync deferred'));
}

export async function wallets(req:Request,t:Team,env:TeamEnv){
  if(!t.finance)throw forbidden();
  const {workspace,db,fence}=t;
  if(req.method!=='GET'){
    const p=await input(req,z.discriminatedUnion('action',[
      z.object({action:z.literal('add'),name:line(70),address:line(34).refine(validTron),contract:line(34).refine(validTron).default(usdt),since:z.iso.date()}).strict(),
      z.object({action:z.literal('sync'),id:z.uuid()}).strict(),
      z.object({action:z.literal('active'),id:z.uuid(),active:z.boolean()}).strict(),
    ]));
    if(p.action==='sync')return syncWallet(db,env,workspace,p.id);
    const id=p.action==='add'?randomUUID():p.id;
    if(p.action==='add'&&(Date.parse(p.since)>Date.now()||p.since<'2019-01-01'))throw invalid();
    const change=p.action==='add'?db.prepare(`INSERT INTO lg_team_wallets(id,workspace_id,address,name,created_at,member_id,since,contract)
        SELECT ?,?,?,?,?,?,?,? WHERE ${fence.sql}
        AND NOT EXISTS(SELECT 1 FROM lg_team_transfers x JOIN lg_team_requests r ON r.workspace_id=x.workspace_id AND r.transfer=x.id
          WHERE x.workspace_id=? AND x.recipient=?) ON CONFLICT DO NOTHING`)
        .bind(id,workspace,p.address,labelFor(env,workspace,id,p.name),now(),t.key,Date.parse(p.since),p.contract,...fence.values,workspace,p.address):
      db.prepare(`UPDATE lg_team_wallets SET active=?,lease=NULL,lease_until=0 WHERE workspace_id=? AND id=? AND ${fence.sql}`)
        .bind(+p.active,workspace,id,...fence.values);
    const [changed]=await db.batch([change,audit(t,'wallet.'+p.action,id)]);
    if(!changed.meta.changes){
      if(p.action==='add'){
        const match=await db.prepare(`SELECT x.id FROM lg_team_transfers x JOIN lg_team_requests r
          ON r.workspace_id=x.workspace_id AND r.transfer=x.id WHERE x.workspace_id=? AND x.recipient=? LIMIT 1`)
          .bind(workspace,p.address).first();
        if(match)throw fail(409,'internal','Є звірені оплати на цю адресу. Спершу перевірте їх через пошук за адресою та скасуйте помилкові звірки.');
        if(await db.prepare('SELECT 1 FROM lg_team_wallets WHERE workspace_id=? AND address=? AND contract=?')
          .bind(workspace,p.address,p.contract).first())throw fail(409,'duplicate','Цю адресу вже додано для вибраного токена.');
      }
      throw conflict();
    }
    return {id};
  }
  const params=new URL(req.url).searchParams;
  const {from,to,wallet,page,unmatched,contract,download,q,direction}=parse(z.object({from:z.iso.date(),to:z.iso.date(),wallet:z.uuid().optional(),unmatched:atomic.optional(),
    q:line(80).optional(),direction:z.enum(['incoming','outgoing','internal']).optional(),
    download:z.literal('all').optional(),contract:line(34).refine(validTron).default(usdt),page:z.coerce.number().int().positive().max(10000).default(1)}).strict(),Object.fromEntries(params));
  if(from>to||unmatched&&contract!==usdt)throw invalid();
  const list=(await db.prepare(`SELECT id,address,name,contract,symbol,decimals,active,since,through,balance,checked,error,cursor IS NOT NULL AS more
    FROM lg_team_wallets WHERE workspace_id=? ORDER BY active DESC,name`).bind(workspace).all<{
    id:string;address:string;name:string;contract:string;symbol:string|null;decimals:number|null;active:number;since:number;through:number|null;balance:string|null;
    checked:string|null;error:string|null;more:number}>()).results;
  for(const w of list)w.name=readLabel(t,w.id,w.name)
  list.sort((a,b)=>b.active-a.active||a.name.localeCompare(b.name))
  const assets=new Map<string,{symbol:string;decimals:number|null}>([[usdt,{symbol:'USDT',decimals:6}]]);
  for(const w of list){
    if(w.contract===usdt)continue;
    const info=assets.get(w.contract);
    if(info?.decimals!=null&&w.decimals!==null&&w.decimals!==info.decimals)throw fail(409,'token','Перевірте точність токена в TronGrid.');
    if(!info||info.decimals===null)assets.set(w.contract,{symbol:w.symbol||'TRC20',decimals:w.decimals});
  }
  const asset=assets.get(contract);
  if(!asset)throw unavailable();
  const address=wallet?list.find(w=>w.id===wallet&&w.contract===contract)?.address:null;
  if(wallet&&!address)throw forbidden();
  // Classify across every company address, even if the report is filtered to a
  // single wallet. Apply filters before the limit, totals, paging and export.
  const rows=(await db.prepare(`WITH movements AS (
    SELECT x.id,tx,block_time AS time,sender,recipient,x.amount,r.id AS requestId,r.purpose,r.requester,
      CASE WHEN NOT EXISTS(SELECT 1 FROM lg_team_wallets own WHERE own.workspace_id=x.workspace_id AND own.address=x.sender) THEN 'incoming'
        WHEN EXISTS(SELECT 1 FROM lg_team_wallets own WHERE own.workspace_id=x.workspace_id AND own.address=x.recipient) THEN 'internal'
        ELSE 'outgoing' END AS direction
    FROM lg_team_transfers x LEFT JOIN lg_team_requests r ON r.workspace_id=x.workspace_id AND r.transfer=x.id
    WHERE x.workspace_id=? AND x.contract=? AND block_time>=? AND block_time<? AND (? IS NULL OR sender=? OR recipient=?)
      AND (? IS NULL OR instr(x.id,lower(?))>0 OR instr(sender,?)>0 OR instr(recipient,?)>0)
    )
    SELECT * FROM movements WHERE (? IS NULL OR direction=?) AND (? IS NULL OR (requestId IS NULL AND amount=? AND direction='outgoing'))
    ORDER BY time DESC,id DESC LIMIT 10001`)
    .bind(workspace,contract,Date.parse(from),Date.parse(to)+86400000,address??null,address??null,address??null,
      q??null,q??null,q??null,q??null,direction??null,direction??null,unmatched??null,unmatched??null)
    .all<{id:string;tx:string;time:number;sender:string;recipient:string;amount:string;requestId:string|null;purpose:string|null;requester:string|null;
      direction:'internal'|'incoming'|'outgoing'}>()).results;
  if(rows.length>10000)throw fail(422,'many','Виберіть менший період для обліку.');
  const totals={incoming:BigInt(0),outgoing:BigInt(0),internal:BigInt(0)};
  for(const x of rows)totals[x.direction]+=BigInt(x.amount);
  for(const x of rows)if(x.requestId){
    if(x.purpose)x.purpose=reveal(t,x.requestId,'purpose',x.purpose);
    if(x.requester)x.requester=reveal(t,x.requestId,'requester',x.requester);
  }
  return {asset:{...asset,contract},assets:[...assets.entries()].map(([contract,info])=>({contract,...info})),list:list.filter(w=>w.contract===contract),rows:download?rows:rows.slice((page-1)*50,page*50),count:rows.length,incoming:String(totals.incoming),
    outgoing:String(totals.outgoing),internal:String(totals.internal),net:String(totals.incoming-totals.outgoing)};
}
