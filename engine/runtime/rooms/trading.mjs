import {command,rate,requireThat,available,permit,current,uid,isId,time,one,single} from './base.mjs'
import {find,exact,multiply,commission,prices,total,marketList,candles} from './markets.mjs'
import {account,books,createBook,funds,holding,pending,reserved,locked,post,journal,overview} from './books.mjs'

// No external order transport. Every execution modifies a simulation book
// owned by the current principal, under the same SQLite transaction as intent.
function execution(q,ref){
  let price=multiply(ref,q.side==='buy'?10000+q.slip:10000-q.slip,10000)
  if(q.kind==='limit')price=q.side==='buy'?Math.min(q.price,price):Math.max(q.price,price)
  const gross=total(price,q.units),fee=commission(gross,q.fee)
  return {price,gross,fee,delta:(q.side==='buy'?-gross:gross)-fee}
}
function capacity(db,book,q,fill,other){
  const h=holding(db,book.id,q.symbol)
  if(fill.gross<1||fill.gross>1e12||fill.delta+book.cash>1e12)return 'cash_limit'
  if(q.side==='buy'){
    if(book.cash+fill.delta<reserved(other))return 'not_enough_cash'
    // Bound the entire book even if all simulated positions later reprice to
    // one million USD. This keeps total marked cents within safe integer range.
    const held=db.prepare('SELECT coalesce(sum(units),0) units FROM bos_practice_holdings WHERE book=?').get(book.id).units
    if(held+q.units>1e12||h.basis+fill.gross>1e12)return 'too_large'
  }else if(h.units-locked(other,q.symbol)<q.units)return 'not_enough_units'
}
function fill(db,book,q,row,operation){
  const buy=q.side==='buy',h=holding(db,book.id,q.symbol)
  const units=buy?q.units:-q.units
  const basis=buy?row.gross:-(q.units===h.units?h.basis:multiply(h.basis,q.units,h.units))
  const gain=buy?0:row.gross+basis
  db.prepare(`INSERT INTO bos_practice_holdings VALUES(?,?,?,?) ON CONFLICT(book,symbol) DO UPDATE SET
    units=excluded.units,basis=excluded.basis`).run(book.id,q.symbol,h.units+units,h.basis+basis)
  post(db,book,{operation,kind:q.side,symbol:q.symbol,units,price:row.price,delta:row.delta,basis,gain,fee:row.fee})
}
const meets=(q,ref)=>(q.kind==='limit')===(q.side==='buy')?ref<=q.price:ref>=q.price
function preview(db,book,b,ref){
  requireThat(one(b.side,['buy','sell'])&&one(b.kind,['market','limit','stop'])&&exact(b.units,1e12))
  const price=b.kind==='market'?ref:requireThat(exact(b.price,1e12))&&b.price
  const q={symbol:b.symbol,side:b.side,kind:b.kind,units:b.units,price,fee:book.fee,slip:book.slip}
  if(q.kind!=='market'){
    requireThat([3600,86400,604800].includes(b.seconds))
    requireThat(!meets(q,ref),422,'already_crossed')
    q.seconds=b.seconds
  }
  const orders=pending(db,book.id)
  requireThat(q.kind==='market'||orders.length<100,409,'order_limit')
  const estimate=execution(q,price)
  const fail=capacity(db,book,q,estimate,orders)
  if(fail)requireThat(false,409,fail)
  const id=uid(),expires=Date.now()+15000
  db.prepare(`INSERT INTO bos_paper_quotes VALUES(?,?,?,?,?) ON CONFLICT(book) DO UPDATE SET
    id=excluded.id,expires=excluded.expires,terms=excluded.terms,revision=excluded.revision`)
    .run(id,book.id,expires,JSON.stringify(q),book.revision)
  return {id,expires,estimate,terms:q,paper:true}
}
function confirm(db,book,b){
  requireThat(isId(b.quote)&&b.confirm===true&&b.paper===true)
  const order=db.prepare('SELECT * FROM bos_paper_quotes WHERE book=? AND id=?').get(book.id,b.quote)
  requireThat(order&&order.revision===book.revision&&order.expires>Date.now(),409,'quote_expired')
  const q=JSON.parse(order.terms),row=execution(q,q.price)
  const fail=capacity(db,book,q,row,pending(db,book.id))
  if(fail)requireThat(false,409,fail)
  db.prepare('DELETE FROM bos_paper_quotes WHERE id=?').run(order.id)
  if(q.kind==='market')fill(db,book,q,row,order.id)
  else{
    db.prepare(`INSERT INTO bos_practice_orders(id,book,symbol,side,kind,units,price,reserve,fee,slip,status,created,expires)
      VALUES(?,?,?,?,?,?,?,?,?,?,'open',?,?)`)
      .run(order.id,book.id,q.symbol,q.side,q.kind,q.units,q.price,q.side==='buy'?-row.delta:0,q.fee,q.slip,time(),Date.now()+q.seconds*1000)
    revise(db,book)
  }
  return {id:order.id,state:q.kind==='market'?'filled':'open'}
}
function revise(db,book){
  current(db.prepare('UPDATE bos_practice_books SET revision=revision+1 WHERE id=? AND revision=?').run(book.id,book.revision).changes===1)
  book.revision++
}
export function settle(db,book,tape,at){
  for(const v of tape.map.values()){
    if(v.alert&&!v.hit){
      const ref=tape.price(v.symbol,at)
      if(v.direction==='above'?ref>=v.alert:ref<=v.alert){
        v.hit=new Date(at).toISOString()
        db.prepare('UPDATE bos_practice_preferences SET hit=? WHERE book=? AND symbol=?').run(v.hit,book.id,v.symbol)
      }
    }
  }
  const list=pending(db,book.id)
  for(const q of list){
    const ref=tape.price(q.symbol,at),expired=at>=q.expires
    if(!expired&&!meets(q,ref))continue
    const row=execution(q,ref)
    const failure=expired?'expired':capacity(db,book,q,row,list.filter(o=>o.id!==q.id&&o.status==='open'))
    q.status=failure||'filled'
    if(!failure)fill(db,book,q,row,q.id)
    else revise(db,book)
    db.prepare("UPDATE bos_practice_orders SET status=?,updated=?,fill=? WHERE id=? AND status='open'")
      .run(q.status,new Date(at).toISOString(),failure?null:row.price,q.id)
  }
}
export function simulateOrders(db){
  const rows=db.prepare(`SELECT id FROM bos_practice_books WHERE id IN
    (SELECT book FROM bos_practice_orders WHERE status='open'
      UNION SELECT book FROM bos_practice_preferences WHERE alert IS NOT NULL AND hit IS NULL)`).all()
  for(const row of rows)db.transaction(()=>{
    const book=db.prepare('SELECT * FROM bos_practice_books WHERE id=?').get(row.id)
    settle(db,book,prices(db,book),Date.now())
  }).immediate()
}
function preference(ctx,book,b){
  const {db}=ctx
  find(b.symbol)
  db.prepare('INSERT OR IGNORE INTO bos_practice_preferences(book,symbol) VALUES(?,?)').run(book.id,b.symbol)
  if(b.op==='watch'){
    requireThat(typeof b.watch==='boolean')
    db.prepare('UPDATE bos_practice_preferences SET watch=? WHERE book=? AND symbol=?').run(+b.watch,book.id,b.symbol)
  }else if(b.op==='alert'){
    requireThat(b.price===null||(exact(b.price,1e12)&&one(b.direction,['above','below'])))
    db.prepare('UPDATE bos_practice_preferences SET alert=?,direction=?,hit=NULL WHERE book=? AND symbol=?')
      .run(b.price,b.price===null?null:b.direction,book.id,b.symbol)
  }else{
    requireThat(b.confirm===true&&b.paper===true&&(b.price===null||exact(b.price,1e12,10000)))
    db.prepare('UPDATE bos_practice_preferences SET scenario=? WHERE book=? AND symbol=?').run(b.price,book.id,b.symbol)
    revise(db,book)
  }
  settle(db,book,prices(db,book),Date.now())
  return {ok:true}
}

export function terminal(ctx,b){
  const {db}=ctx
  if(!ctx.staff)permit(db.prepare('SELECT trading FROM bos_reception WHERE singleton=1').get().trading)
  const at=Date.now()
  if(b.op==='screen'){
    rate(ctx,'market',96)
    const current=b.book?account(ctx,b.book):null
    const tape=prices(db,current),symbol=b.symbol??'AAPL'
    find(symbol)
    if(current)settle(db,current,tape,at)
    return {asOf:at,books:books(ctx),paper:true,markets:marketList(tape,at),symbol,
      chart:candles(tape,symbol,b.period??'1m',at),active:current?.id??null,
      ...(current?overview(db,current,tape,at):{})}
  }
  if(b.op==='ledger'){
    const book=account(ctx,b.book)
    return {journal:journal(db,book,b.before)}
  }
  rate(ctx,'orders',45)
  if(b.op==='preview'){
    const book=account(ctx,b.book),tape=prices(db,book)
    settle(db,book,tape,at)
    return preview(db,book,b,tape.price(b.symbol,at))
  }
  return command(ctx,b,'practice',()=>{
    if(b.op==='createBook')return createBook(ctx,b)
    const book=account(ctx,b.book)
    if(b.op==='confirm')return confirm(db,book,b)
    if(b.op==='cancel'){
      requireThat(isId(b.id))
      current(db.prepare("UPDATE bos_practice_orders SET status='canceled',updated=? WHERE id=? AND book=? AND status='open'")
        .run(time(),b.id,book.id).changes===1)
      revise(db,book)
      return {id:b.id}
    }
    if(['scenario','alert','watch'].includes(b.op)){
      if(b.op==='scenario')current(book.revision===b.revision)
      return preference(ctx,book,b)
    }
    current(book.revision===b.revision)
    if(b.op==='funds')return funds(ctx,book,b)
    if(b.op==='settings'){
      requireThat(single(b.label,40)&&exact(b.fee,500,0)&&exact(b.slip,500,0))
      current(!books(ctx).some(row=>row.id!==book.id&&row.label.toLowerCase()===b.label.toLowerCase()))
      db.prepare('UPDATE bos_practice_books SET label=?,fee=?,slip=?,revision=revision+1 WHERE id=?').run(b.label,b.fee,b.slip,book.id)
      return {ok:true}
    }
    requireThat(false)
  })
}
